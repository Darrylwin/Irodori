import { randomUUID } from 'node:crypto';
import {
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../../common/errors.js';
import { decodeGrid } from '../../common/grid-codec.js';
import { PeriodicLoop } from '../../common/periodic-loop.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { EVENT_WIRE_NAMES } from '../../protocol/events.js';
import { EventBus, type RoomEventMessage } from '../engine/event-bus.js';
import { RoomEngine } from '../engine/room-engine.js';
import { PresenceService } from '../presence/presence.service.js';
import { RoomLifecycleService } from '../rooms/room-lifecycle.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { type BotZone, planRegion } from './bot-planner.js';
import { chooseReplaced, type RoomPresenceView } from './bot-policy.js';

const TICK_MS = 250;

const CLOSING_EVENT_TYPES = new Set<string>([
  EVENT_WIRE_NAMES.ROOM_COMPLETED,
  EVENT_WIRE_NAMES.ROOM_ENDED,
  EVENT_WIRE_NAMES.ROOM_EXPIRED,
]);

interface Plan {
  actionId: string;
  color: number;
  cells: number[];
}

interface StartingState {
  width: number;
  height: number;
  paintableCells: number;
  target: Uint8Array;
  zone: BotZone;
}

interface BotRun extends StartingState {
  roomId: string;
  botId: string;
  replacesId: string;
  credit: number;
  lastTickAt: number;
  plan: Plan | null;
}

/**
 * The bot of the rooms: a participant that takes over the zone of an absent
 * player. It paints through RoomEngine.paint like any human (same queue, same
 * validation), at BOT_CELLS_PER_SECOND, one gesture per region.
 * The state of a run is in memory (ADR 023): a bot left seated by a previous
 * process is taken over again by `reconcile`.
 */
@Injectable()
export class BotService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly runs = new Map<string, BotRun>();
  private readonly loop: PeriodicLoop;
  private unsubscribe: (() => void) | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly engine: RoomEngine,
    private readonly bus: EventBus,
    private readonly presence: PresenceService,
    private readonly rooms: RoomsService,
    private readonly lifecycle: RoomLifecycleService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(BotService.name);
    this.loop = new PeriodicLoop(
      () => this.tick(Date.now()),
      TICK_MS,
      (err) => {
        this.logger.error({ err }, 'A bot pass failed');
      },
    );
  }

  onApplicationBootstrap(): void {
    if (this.config.values.JOBS_ENABLED) this.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }

  start(): void {
    this.unsubscribe ??= this.bus.subscribe((message) => {
      this.onBusEvent(message);
    });
    this.loop.start();
  }

  /** Stops the loop and forgets every run, as a restart of the process does. */
  async stop(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    await this.loop.stop();
    this.runs.clear();
  }

  isRunning(roomId: string): boolean {
    return this.runs.has(roomId);
  }

  /**
   * Decides, for one room, whether the bot starts, goes on or stops. Called by
   * the sweep of the jobs with the presence of the humans of the room.
   */
  async reconcile(
    roomId: string,
    view: RoomPresenceView,
    now: number,
  ): Promise<void> {
    const run = this.runs.get(roomId);
    if (run !== undefined) {
      if (!view.activeHumans.has(run.replacesId)) {
        await this.deactivate(roomId, 'PLAYER_LEFT');
      } else if (view.present.has(run.replacesId)) {
        await this.deactivate(roomId, 'PLAYER_RETURNED');
      }
      return;
    }

    const seatedBot = await this.prisma.roomParticipant.findFirst({
      where: { roomId, kind: 'BOT', status: 'ACTIVE' },
      select: { id: true },
    });
    const replaced = chooseReplaced(view, now, this.config.values.BOT_GRACE_MS);
    if (seatedBot !== null) {
      // Seated by a process that stopped: take the work over again or let it go.
      if (replaced === null) await this.deactivate(roomId, 'PLAYER_RETURNED');
      else await this.resume(roomId, seatedBot.id, replaced);
      return;
    }
    if (replaced !== null) await this.activate(roomId, replaced);
  }

  /** One pass of work of every run. `now` is a parameter so that tests control the clock. */
  async tick(now: number): Promise<void> {
    await Promise.all(
      Array.from(this.runs.values()).map((run) =>
        this.work(run, now).catch((err: unknown) => {
          this.logger.error({ err, roomId: run.roomId }, 'Bot work failed');
        }),
      ),
    );
  }

  // -------------------------------------------------------------------------
  //  Start and stop
  // -------------------------------------------------------------------------

  private async activate(roomId: string, replacesId: string): Promise<void> {
    const state = await this.startingState(roomId, replacesId);
    const seat = await this.rooms.seatBot(roomId, replacesId, state.zone);
    this.register(roomId, seat.participantId, replacesId, state);
    this.logger.info({ roomId, replacesId }, 'Bot activated');
  }

  private async resume(
    roomId: string,
    botId: string,
    replacesId: string,
  ): Promise<void> {
    const state = await this.startingState(roomId, replacesId);
    this.register(roomId, botId, replacesId, state);
    this.logger.info({ roomId, replacesId }, 'Bot taken over again');
  }

  private async deactivate(
    roomId: string,
    reason: 'PLAYER_RETURNED' | 'PLAYER_LEFT',
  ): Promise<void> {
    this.runs.delete(roomId);
    try {
      await this.rooms.dismissBot(roomId, reason);
    } catch (error) {
      if (error instanceof AppError && error.code === 'ROOM_CLOSED') return;
      throw error;
    }
  }

  private register(
    roomId: string,
    botId: string,
    replacesId: string,
    state: StartingState,
  ): void {
    this.runs.set(roomId, {
      roomId,
      botId,
      replacesId,
      ...state,
      credit: 0,
      lastTickAt: Date.now(),
      plan: null,
    });
  }

  /** The zone is centered on the last cell that the replaced player wrote, else on the grid. */
  private async startingState(
    roomId: string,
    replacesId: string,
  ): Promise<StartingState> {
    const [snapshot, row, last] = await Promise.all([
      this.engine.snapshot(roomId),
      this.prisma.room.findUniqueOrThrow({
        where: { id: roomId },
        select: { puzzle: { select: { targetGrid: true } } },
      }),
      this.engine.lastWrittenCell(roomId, replacesId),
    ]);
    const { width, height } = snapshot;
    const center =
      last !== null && last < width * height
        ? last
        : Math.floor(height / 2) * width + Math.floor(width / 2);
    return {
      width,
      height,
      paintableCells: snapshot.paintableCells,
      target: decodeGrid(row.puzzle.targetGrid),
      zone: {
        cx: center % width,
        cy: Math.floor(center / width),
        radius: this.config.values.BOT_ZONE_RADIUS,
      },
    };
  }

  private onBusEvent({ roomId, event }: RoomEventMessage): void {
    // The room closed: the bot just stops, nothing is announced.
    if (CLOSING_EVENT_TYPES.has(event.type)) this.runs.delete(roomId);
  }

  // -------------------------------------------------------------------------
  //  Work
  // -------------------------------------------------------------------------

  private async work(run: BotRun, now: number): Promise<void> {
    if (await this.presence.isPresent(run.roomId, run.replacesId, now)) {
      await this.deactivate(run.roomId, 'PLAYER_RETURNED');
      return;
    }

    const { BOT_CELLS_PER_SECOND, MAX_BATCH_CELLS } = this.config.values;
    const elapsedSeconds = Math.max(now - run.lastTickAt, 0) / 1000;
    run.lastTickAt = now;
    // At most one second of work is saved up, so that a pause never turns into a burst.
    run.credit = Math.min(
      run.credit + elapsedSeconds * BOT_CELLS_PER_SECOND,
      BOT_CELLS_PER_SECOND,
    );
    const budget = Math.floor(run.credit);
    if (budget < 1) return;

    run.plan ??= await this.nextPlan(run);
    const plan = run.plan;
    if (plan === null) return;

    const batch = plan.cells.splice(0, Math.min(budget, MAX_BATCH_CELLS));
    run.credit -= batch.length;
    try {
      const result = await this.engine.paint(run.roomId, run.botId, {
        opId: randomUUID(),
        actionId: plan.actionId,
        cells: batch.map((index): [number, number] => [index, plan.color]),
      });
      if (result.kind === 'applied' && result.correct === run.paintableCells) {
        await this.complete(run);
        return;
      }
    } catch (error) {
      run.plan = null;
      if (error instanceof AppError && error.code === 'ROOM_CLOSED') {
        this.runs.delete(run.roomId);
        return;
      }
      throw error;
    }
    if (plan.cells.length === 0) run.plan = null;
  }

  private async nextPlan(run: BotRun): Promise<Plan | null> {
    const snapshot = await this.engine.snapshot(run.roomId);
    const region = planRegion({
      grid: decodeGrid(snapshot.grid),
      target: run.target,
      width: run.width,
      height: run.height,
      zone: run.zone,
    });
    if (region === null) return null;
    return { actionId: randomUUID(), color: region.color, cells: region.cells };
  }

  /** The bot finished the picture: the room closes like any completed room. */
  private async complete(run: BotRun): Promise<void> {
    this.runs.delete(run.roomId);
    try {
      await this.lifecycle.close(run.roomId, 'COMPLETED', null);
    } catch (error) {
      if (error instanceof AppError && error.code === 'ROOM_CLOSED') return;
      throw error;
    }
  }
}

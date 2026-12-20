import type { OnModuleDestroy } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import { PinoLogger } from 'nestjs-pino';
import type { Namespace, Socket } from 'socket.io';
import { z } from 'zod';
import type { AuthContext } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  EVENT_WIRE_NAMES,
  type EventDto,
  PROTOCOL_VERSION,
} from '../../protocol/events.js';
import {
  type JoinCommand,
  type JoinSuccessAck,
  type LeaveSuccessAck,
  type PaintSuccessAck,
  type UndoSuccessAck,
  cursorCommandSchema,
  joinCommandSchema,
  leaveCommandSchema,
  paintCommandSchema,
  undoCommandSchema,
} from '../../protocol/realtime.schemas.js';
import { TokenService } from '../auth/token.service.js';
import { EventBus, type RoomEventMessage } from '../engine/event-bus.js';
import {
  type EngineSnapshot,
  type RecoveryOutcome,
  RoomEngine,
} from '../engine/room-engine.js';
import { RebuildService } from '../journal/rebuild.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { RoomLifecycleService } from '../rooms/room-lifecycle.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { type AckFn, replier, toErrorAck } from './ack.js';
import { ConnectionLimits, type LimitedCommand } from './connection-limits.js';
import { parseCommand } from './parse-command.js';

const MAX_TOKEN_LENGTH = 4_096;
const tokenSchema = z.string().min(1).max(MAX_TOKEN_LENGTH);
const CLOSING_EVENT_TYPES = new Set<string>([
  EVENT_WIRE_NAMES.ROOM_COMPLETED,
  EVENT_WIRE_NAMES.ROOM_ENDED,
  EVENT_WIRE_NAMES.ROOM_EXPIRED,
]);

interface Connection {
  socket: Socket;
  auth: AuthContext;
  limits: ConnectionLimits;
  roomId: string | null;
  participantId: string | null;
  /** idle: no room. joining: events are buffered. joined: events are delivered. */
  phase: 'idle' | 'joining' | 'joined';
  /** Events published while the join was being prepared. */
  buffer: EventDto[];
  /** Position of the last event delivered. An event is delivered only if it is after it. */
  epoch: number;
  minSeq: number;
  cellCount: number;
  paintableCells: number;
  hasPresence: boolean;
  roomClosed: boolean;
  lastCursorAt: number;
}

/**
 * The real time gateway: it authenticates, validates, limits the rate,
 * delegates to the engine and broadcasts. It holds no game logic.
 *
 * Order: the gateway is the subscriber of the bus that broadcasts, and it
 * emits straight to its own registry of connections (no Socket.IO room), so
 * the order that the clients see is the order of the bus, that is the order
 * of seq. A connection that is joining buffers what the bus publishes: the
 * answer to room.join leaves first, then the buffer, so no event is lost or
 * duplicated between the state that was read and the live feed.
 */
@WebSocketGateway({ namespace: 'play' })
export class PlayGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly handshakes = new WeakMap<Socket, AuthContext>();
  private readonly connections = new Map<string, Connection>();
  private readonly byRoom = new Map<string, Set<Connection>>();
  /** The one active connection of each participant. */
  private readonly active = new Map<string, Connection>();
  private readonly recoveries = new Map<
    string,
    Promise<RecoveryOutcome | 'skipped'>
  >();
  private unsubscribe: (() => void) | undefined;
  private timer: NodeJS.Timeout | undefined;
  private refreshing = false;
  private closing = false;

  constructor(
    private readonly tokens: TokenService,
    private readonly engine: RoomEngine,
    private readonly bus: EventBus,
    private readonly presence: PresenceService,
    private readonly rooms: RoomsService,
    private readonly lifecycle: RoomLifecycleService,
    private readonly rebuild: RebuildService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(PlayGateway.name);
  }

  // -------------------------------------------------------------------------
  //  Lifecycle
  // -------------------------------------------------------------------------

  afterInit(server: Namespace): void {
    // The token is verified once, in the handshake: signature, expiry and the
    // denylist of the sessions. Membership is checked at room.join.
    server.use((socket, next) => {
      this.authenticate(socket).then(
        () => {
          next();
        },
        () => {
          next(new Error('UNAUTHENTICATED'));
        },
      );
    });
    this.unsubscribe = this.bus.subscribe((message) => {
      this.onBusEvent(message);
    });
    this.timer = setInterval(() => {
      if (this.refreshing) return;
      this.refreshing = true;
      this.fire(
        this.refresh().finally(() => {
          this.refreshing = false;
        }),
        'presence refresh',
      );
    }, this.config.values.PRESENCE_REFRESH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    // At shutdown the sockets close on their own: the presence entries expire.
    this.closing = true;
    clearInterval(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  handleConnection(socket: Socket): void {
    const auth = this.handshakes.get(socket);
    if (auth === undefined) {
      socket.disconnect(true);
      return;
    }
    const conn: Connection = {
      socket,
      auth,
      limits: new ConnectionLimits(Date.now()),
      roomId: null,
      participantId: null,
      phase: 'idle',
      buffer: [],
      epoch: 0,
      minSeq: 0,
      cellCount: 0,
      paintableCells: 0,
      hasPresence: false,
      roomClosed: false,
      lastCursorAt: 0,
    };
    this.connections.set(socket.id, conn);

    socket.on('room.join', (payload: unknown, ack: unknown) => {
      this.fire(this.onJoin(conn, payload, replier(ack)), 'room.join');
    });
    socket.on('cells.paint', (payload: unknown, ack: unknown) => {
      this.fire(this.onPaint(conn, payload, replier(ack)), 'cells.paint');
    });
    socket.on('action.undo', (payload: unknown, ack: unknown) => {
      this.fire(this.onUndo(conn, payload, replier(ack)), 'action.undo');
    });
    socket.on('room.leave', (payload: unknown, ack: unknown) => {
      this.onLeave(conn, payload, replier(ack));
    });
    socket.on('cursor.move', (payload: unknown) => {
      this.onCursor(conn, payload);
    });
  }

  handleDisconnect(socket: Socket): void {
    const conn = this.connections.get(socket.id);
    if (conn === undefined) return;
    this.connections.delete(socket.id);
    this.release(conn);
  }

  // -------------------------------------------------------------------------
  //  Handshake
  // -------------------------------------------------------------------------

  private async authenticate(socket: Socket): Promise<void> {
    const token = tokenSchema.safeParse(socket.handshake.auth['token']);
    if (!token.success) {
      throw new AppError('UNAUTHENTICATED', 'Missing token');
    }
    this.handshakes.set(
      socket,
      await this.tokens.verifyAccessToken(token.data),
    );
  }

  // -------------------------------------------------------------------------
  //  room.join
  // -------------------------------------------------------------------------

  private async onJoin(
    conn: Connection,
    payload: unknown,
    reply: AckFn,
  ): Promise<void> {
    try {
      const command = parseCommand(joinCommandSchema, payload);
      this.assertAllowed(conn, 'join');
      await this.join(conn, command, reply);
    } catch (error) {
      // A join that fails after the registration leaves nothing behind.
      if (conn.phase === 'joining') this.release(conn);
      reply(this.failure(error));
    }
  }

  private async join(
    conn: Connection,
    command: JoinCommand,
    reply: AckFn,
  ): Promise<void> {
    const { roomId } = command;
    if (conn.roomId !== null) {
      if (conn.roomId === roomId) {
        // The same room again (a resynchronisation): events wait in the buffer.
        conn.phase = 'joining';
        conn.buffer = [];
      } else {
        this.release(conn);
      }
    }

    const participantId = await this.authorize(conn.auth.userId, roomId);
    await this.ensureLive(roomId);

    this.replaceActive(participantId, conn);
    conn.roomId = roomId;
    conn.participantId = participantId;
    conn.roomClosed = false;
    conn.phase = 'joining';
    conn.buffer = [];
    this.membersOf(roomId).add(conn);
    this.active.set(participantId, conn);

    const snapshot = await this.engine.snapshot(roomId);
    if (snapshot.status !== 'ACTIVE') {
      throw new AppError('ROOM_CLOSED', 'The room is closed');
    }
    const resumeFrom = this.resumePoint(command, snapshot);
    const events =
      resumeFrom === null
        ? undefined
        : await this.readMissedEvents(roomId, resumeFrom);
    await this.presence.connect(roomId, participantId);
    const room = await this.rooms.getRoom(roomId);

    // The connection was closed or replaced while the state was being read.
    if (conn.phase !== 'joining') {
      if (!this.active.has(participantId)) {
        await this.presence.disconnect(roomId, participantId);
      }
      return;
    }

    // No await from here to the end: the answer, then the buffer, in one tick.
    const mode = events === undefined ? 'full' : 'delta';
    conn.epoch = snapshot.epoch;
    conn.minSeq =
      events === undefined
        ? snapshot.seq
        : (events.at(-1)?.seq ?? resumeFrom ?? snapshot.seq);
    conn.cellCount = snapshot.width * snapshot.height;
    conn.paintableCells = snapshot.paintableCells;
    conn.phase = 'joined';
    conn.hasPresence = true;

    const ack: JoinSuccessAck = {
      ok: true,
      participantId,
      epoch: snapshot.epoch,
      seq: conn.minSeq,
      mode,
      ...(events === undefined ? { grid: snapshot.grid } : { events }),
      room,
      present: this.presentOf(roomId),
    };
    reply(ack);

    const buffered = conn.buffer;
    conn.buffer = [];
    for (const event of buffered) this.deliver(conn, event);
    this.broadcastPresence(roomId);
  }

  /** The caller is an ACTIVE participant of a room that is ACTIVE. */
  private async authorize(userId: string, roomId: string): Promise<string> {
    const row = await this.prisma.roomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { id: true, status: true, room: { select: { status: true } } },
    });
    if (row === null || row.status === 'LEFT') {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    if (row.status === 'REMOVED') {
      throw new AppError(
        'REMOVED_FROM_ROOM',
        'You were removed from this room',
      );
    }
    if (row.room.status !== 'ACTIVE') {
      throw new AppError('ROOM_CLOSED', 'The room is closed');
    }
    return row.id;
  }

  /**
   * A room that is ACTIVE in PostgreSQL but absent from Redis is rebuilt from
   * the journal. Two joins at once share one recovery.
   */
  private async ensureLive(roomId: string): Promise<void> {
    if (await this.engine.exists(roomId)) return;
    let recovery = this.recoveries.get(roomId);
    if (recovery === undefined) {
      recovery = this.rebuild.recoverRoom(roomId).finally(() => {
        this.recoveries.delete(roomId);
      });
      this.recoveries.set(roomId, recovery);
    }
    if ((await recovery) === 'skipped') {
      throw new AppError('ROOM_CLOSED', 'The room is closed');
    }
  }

  /** The new connection of a participant replaces the old one, which is cut. */
  private replaceActive(participantId: string, conn: Connection): void {
    const old = this.active.get(participantId);
    if (old === undefined || old === conn) return;
    // Removed from the map first: its disconnection must neither remove the
    // presence nor note an absence, the participant is still connected.
    this.active.delete(participantId);
    this.release(old);
    this.logger.info({ participantId }, 'Connection replaced');
    old.socket.disconnect(true);
  }

  /** The seq to resume from, or null when the client needs the full state. */
  private resumePoint(
    command: JoinCommand,
    snapshot: EngineSnapshot,
  ): number | null {
    const { lastSeq, epoch } = command;
    if (lastSeq === undefined || epoch !== snapshot.epoch) return null;
    if (lastSeq > snapshot.seq) return null;
    if (snapshot.seq - lastSeq > this.config.values.DELTA_RESYNC_MAX_EVENTS) {
      return null;
    }
    return lastSeq;
  }

  /** Undefined when the journal cannot give the events: the client gets the full state. */
  private async readMissedEvents(
    roomId: string,
    afterSeq: number,
  ): Promise<EventDto[] | undefined> {
    try {
      return await this.engine.eventsSince(
        roomId,
        afterSeq,
        this.config.values.DELTA_RESYNC_MAX_EVENTS,
      );
    } catch (err) {
      this.logger.warn({ err, roomId }, 'Delta impossible, sending full state');
      return undefined;
    }
  }

  // -------------------------------------------------------------------------
  //  Commands
  // -------------------------------------------------------------------------

  private async onPaint(
    conn: Connection,
    payload: unknown,
    reply: AckFn,
  ): Promise<void> {
    let completedRoom: string | null = null;
    const ack = await this.guarded(async (): Promise<PaintSuccessAck> => {
      const { roomId, participantId } = this.requireJoined(conn);
      const command = parseCommand(paintCommandSchema, payload);
      this.assertAllowed(conn, 'paint');
      const result = await this.engine.paint(roomId, participantId, {
        opId: command.opId,
        actionId: command.actionId,
        cells: command.cells,
      });
      switch (result.kind) {
        case 'applied':
          if (result.correct === conn.paintableCells) completedRoom = roomId;
          return { ok: true, seq: result.seq };
        case 'duplicate':
          return { ok: true, seq: result.seq };
        case 'noop':
          return { ok: true, seq: null };
      }
    });
    reply(ack);
    if (completedRoom !== null) this.complete(completedRoom);
  }

  private async onUndo(
    conn: Connection,
    payload: unknown,
    reply: AckFn,
  ): Promise<void> {
    let completedRoom: string | null = null;
    const ack = await this.guarded(async (): Promise<UndoSuccessAck> => {
      const { roomId, participantId } = this.requireJoined(conn);
      const command = parseCommand(undoCommandSchema, payload);
      this.assertAllowed(conn, 'undo');
      const result = await this.engine.undo(roomId, participantId, {
        opId: command.opId,
      });
      if (result.kind === 'applied') {
        if (result.correct === conn.paintableCells) completedRoom = roomId;
      }
      return { ok: true, seq: result.seq, restored: result.restored };
    });
    reply(ack);
    if (completedRoom !== null) this.complete(completedRoom);
  }

  /**
   * ASSUMPTION: room.leave leaves the live room (no more events, no more
   * presence), not the membership: the participant stays a member and can
   * join again. Leaving the room for good is POST /v1/rooms/:id/leave.
   */
  private onLeave(conn: Connection, payload: unknown, reply: AckFn): void {
    try {
      this.requireJoined(conn);
      parseCommand(leaveCommandSchema, payload);
      this.release(conn);
      const ack: LeaveSuccessAck = { ok: true };
      reply(ack);
    } catch (error) {
      reply(this.failure(error));
    }
  }

  /** No acknowledgement: a cursor that is invalid or too frequent is dropped. */
  private onCursor(conn: Connection, payload: unknown): void {
    if (conn.phase !== 'joined') return;
    const { roomId, participantId } = conn;
    if (roomId === null || participantId === null) return;
    const command = cursorCommandSchema.safeParse(payload);
    if (!command.success) return;

    const now = Date.now();
    if (!conn.limits.allow('cursor', now)) return;
    // At most CURSOR_MAX_PER_S broadcasts per second and per participant.
    if (now - conn.lastCursorAt < 1000 / this.config.values.CURSOR_MAX_PER_S) {
      return;
    }
    if (command.data.i !== null && command.data.i >= conn.cellCount) return;
    conn.lastCursorAt = now;
    this.broadcastCursor(roomId, participantId, command.data.i);
  }

  private requireJoined(conn: Connection): {
    roomId: string;
    participantId: string;
  } {
    const { roomId, participantId } = conn;
    if (conn.phase !== 'joined' || roomId === null || participantId === null) {
      throw new AppError('NOT_JOINED', 'Join a room first');
    }
    return { roomId, participantId };
  }

  /** The refusal is answered, and a connection that keeps being refused is cut. */
  private assertAllowed(conn: Connection, command: LimitedCommand): void {
    const now = Date.now();
    if (conn.limits.allow(command, now)) return;
    if (conn.limits.recordOverflow(now)) {
      // After the acknowledgement of this refusal.
      setImmediate(() => {
        conn.socket.disconnect(true);
      });
    }
    throw new AppError('RATE_LIMITED', 'Too many commands, slow down');
  }

  private async guarded<T extends object>(
    work: () => Promise<T>,
  ): Promise<T | ReturnType<PlayGateway['failure']>> {
    try {
      return await work();
    } catch (error) {
      return this.failure(error);
    }
  }

  private failure(error: unknown) {
    const { ack, unexpected } = toErrorAck(error);
    if (unexpected) {
      this.logger.error({ err: error }, 'Unhandled real time error');
    }
    return ack;
  }

  /** The room is complete: it closes right after the command that finished it. */
  private complete(roomId: string): void {
    this.fire(
      this.lifecycle
        .close(roomId, 'COMPLETED', null)
        .catch((error: unknown) => {
          // Two commands that both complete the room: the second finds it closed.
          if (error instanceof AppError && error.code === 'ROOM_CLOSED') return;
          throw error;
        }),
      'close a completed room',
    );
  }

  // -------------------------------------------------------------------------
  //  Registry, broadcast
  // -------------------------------------------------------------------------

  private membersOf(roomId: string): Set<Connection> {
    let members = this.byRoom.get(roomId);
    if (members === undefined) {
      members = new Set();
      this.byRoom.set(roomId, members);
    }
    return members;
  }

  /** Removes the connection from the room it joined. Presence goes only if it was the active one. */
  private release(conn: Connection): void {
    const { roomId, participantId } = conn;
    if (roomId === null || participantId === null) return;

    const members = this.byRoom.get(roomId);
    members?.delete(conn);
    if (members?.size === 0) this.byRoom.delete(roomId);

    const wasActive = this.active.get(participantId) === conn;
    if (wasActive) this.active.delete(participantId);
    const hadPresence = conn.hasPresence;

    conn.roomId = null;
    conn.participantId = null;
    conn.phase = 'idle';
    conn.buffer = [];
    conn.hasPresence = false;

    if (this.closing || !wasActive || !hadPresence) return;
    this.fire(this.presence.disconnect(roomId, participantId), 'presence');
    this.broadcastCursor(roomId, participantId, null);
    this.broadcastPresence(roomId);
  }

  private presentOf(roomId: string): string[] {
    const present = new Set<string>();
    for (const conn of this.byRoom.get(roomId) ?? []) {
      if (conn.phase === 'joined' && conn.participantId !== null) {
        present.add(conn.participantId);
      }
    }
    return Array.from(present);
  }

  private broadcastPresence(roomId: string): void {
    const message = { v: PROTOCOL_VERSION, present: this.presentOf(roomId) };
    for (const conn of this.byRoom.get(roomId) ?? []) {
      if (conn.phase === 'joined') conn.socket.emit('presence', message);
    }
  }

  private broadcastCursor(
    roomId: string,
    participantId: string,
    i: number | null,
  ): void {
    const message = { v: PROTOCOL_VERSION, participantId, i };
    for (const conn of this.byRoom.get(roomId) ?? []) {
      if (conn.phase === 'joined' && conn.participantId !== participantId) {
        conn.socket.volatile.emit('cursor', message);
      }
    }
  }

  private onBusEvent({ roomId, event }: RoomEventMessage): void {
    const members = this.byRoom.get(roomId);
    if (members === undefined) return;
    for (const conn of Array.from(members)) {
      if (conn.phase === 'joining') conn.buffer.push(event);
      else if (conn.phase === 'joined') this.deliver(conn, event);
    }
    if (CLOSING_EVENT_TYPES.has(event.type)) {
      for (const conn of members) {
        conn.hasPresence = false;
        conn.roomClosed = true;
      }
      return;
    }

    // The participant gets the event, then the connection is cut: his
    // membership is over.
    if (
      (event.type === 'member.removed' || event.type === 'member.left') &&
      event.participantId !== null
    ) {
      const target = this.active.get(event.participantId);
      if (target?.roomId === roomId) target.socket.disconnect(true);
    }
  }

  /**
   * An event is delivered if it is after the last one of the connection. After
   * a rebuild the epoch grows and seq can go back: the epoch decides first.
   */
  private deliver(conn: Connection, event: EventDto): void {
    if (event.epoch < conn.epoch) return;
    if (event.epoch === conn.epoch && event.seq <= conn.minSeq) return;
    conn.epoch = event.epoch;
    conn.minSeq = event.seq;
    conn.socket.emit('evt', event);
  }

  // -------------------------------------------------------------------------
  //  Presence refresh and membership check
  // -------------------------------------------------------------------------

  /**
   * ASSUMPTION: membership is checked at room.join, then by events (removal,
   * departure) and here, at every refresh, with one grouped query. A
   * participant who is no longer ACTIVE is cut within PRESENCE_REFRESH_MS
   * even if the event that announces it could not be appended.
   */
  private async refresh(): Promise<void> {
    const joined: Connection[] = [];
    for (const [roomId, members] of Array.from(this.byRoom.entries())) {
      const ids = new Set<string>();
      for (const conn of members) {
        if (conn.phase === 'joined' && conn.participantId !== null) {
          if (!conn.roomClosed) ids.add(conn.participantId);
          joined.push(conn);
        }
      }
      await this.presence.refresh(roomId, Array.from(ids));
    }
    if (joined.length === 0) return;

    const rows = await this.prisma.roomParticipant.findMany({
      where: {
        id: {
          in: joined.flatMap((conn) =>
            conn.participantId === null ? [] : [conn.participantId],
          ),
        },
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    const valid = new Set(rows.map((row) => row.id));
    for (const conn of joined) {
      if (conn.participantId !== null && !valid.has(conn.participantId)) {
        conn.socket.disconnect(true);
      }
    }
  }

  private fire(work: Promise<unknown>, what: string): void {
    work.catch((err: unknown) => {
      this.logger.error({ err }, `Real time task failed: ${what}`);
    });
  }
}

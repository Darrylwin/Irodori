import {
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PeriodicLoop } from '../../common/periodic-loop.js';
import { ConfigService } from '../../config/config.service.js';
import { RoomLifecycleService } from '../rooms/room-lifecycle.service.js';
import { MaintenanceService } from './maintenance.service.js';
import { MetricsService } from './metrics.service.js';
import { RoomSweepService } from './room-sweep.service.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Schedules the periodic jobs: a fast loop over the rooms and a slow loop of maintenance. */
@Injectable()
export class SweeperService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly fast: PeriodicLoop;
  private readonly slow: PeriodicLoop;
  private lastHourly = 0;
  private lastDaily = 0;

  constructor(
    private readonly config: ConfigService,
    private readonly roomSweep: RoomSweepService,
    private readonly maintenance: MaintenanceService,
    private readonly metrics: MetricsService,
    private readonly lifecycle: RoomLifecycleService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(SweeperService.name);
    const onError = (err: unknown) => {
      this.logger.error({ err }, 'A sweep pass failed');
    };
    this.fast = new PeriodicLoop(
      () => this.runFast(Date.now()),
      config.values.SWEEP_FAST_MS,
      onError,
    );
    this.slow = new PeriodicLoop(
      () => this.runSlow(Date.now()),
      config.values.SWEEP_SLOW_MS,
      onError,
    );
  }

  onApplicationBootstrap(): void {
    if (!this.config.values.JOBS_ENABLED) return;
    this.fast.start();
    this.slow.start();
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.fast.stop(), this.slow.stop()]);
  }

  runFast(now: number): Promise<void> {
    return this.roomSweep.sweep(now);
  }

  async runSlow(now: number): Promise<void> {
    await this.attempt('metrics', () => this.metrics.sample(now));
    await this.attempt('idle rooms', () =>
      this.maintenance.expireIdleRooms(now),
    );
    await this.attempt('journals', () => this.maintenance.purgeJournals(now));
    await this.attempt('interrupted closings', () =>
      this.lifecycle.resumeInterrupted(),
    );
    if (now - this.lastHourly >= HOUR_MS) {
      this.lastHourly = now;
      await this.attempt('sessions', () => this.maintenance.purgeSessions(now));
    }
    if (now - this.lastDaily >= DAY_MS) {
      this.lastDaily = now;
      await this.attempt('inactive guests', () =>
        this.maintenance.anonymizeInactiveGuests(now),
      );
    }
  }

  private async attempt(
    step: string,
    task: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await task();
    } catch (err) {
      this.logger.error({ err }, `Maintenance step failed: ${step}`);
    }
  }
}

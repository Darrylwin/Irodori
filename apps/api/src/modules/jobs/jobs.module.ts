import { Module } from '@nestjs/common';
import { BotModule } from '../bot/bot.module.js';
import { EngineModule } from '../engine/engine.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { MaintenanceService } from './maintenance.service.js';
import { MetricsService } from './metrics.service.js';
import { RoomSweepService } from './room-sweep.service.js';
import { SweeperService } from './sweeper.service.js';

@Module({
  imports: [BotModule, EngineModule, PresenceModule, RoomsModule],
  providers: [
    RoomSweepService,
    MaintenanceService,
    MetricsService,
    SweeperService,
  ],
})
export class JobsModule {}

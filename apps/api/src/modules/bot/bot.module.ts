import { Module } from '@nestjs/common';
import { EngineModule } from '../engine/engine.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { BotService } from './bot.service.js';

@Module({
  imports: [EngineModule, PresenceModule, RoomsModule],
  providers: [BotService],
  exports: [BotService],
})
export class BotModule {}

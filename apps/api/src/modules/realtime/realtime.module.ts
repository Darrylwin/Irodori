import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EngineModule } from '../engine/engine.module.js';
import { JournalModule } from '../journal/journal.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { PlayGateway } from './play.gateway.js';

@Module({
  imports: [
    AuthModule,
    EngineModule,
    JournalModule,
    PresenceModule,
    RoomsModule,
  ],
  providers: [PlayGateway],
})
export class RealtimeModule {}

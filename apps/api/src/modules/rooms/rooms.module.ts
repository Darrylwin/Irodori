import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EngineModule } from '../engine/engine.module.js';
import { InvitesModule } from '../invites/invites.module.js';
import { JournalModule } from '../journal/journal.module.js';
import { AccountOnlyGuard } from './account-only.guard.js';
import { InviteLinksController } from './invite-links.controller.js';
import { RoomClosureResume } from './room-closure-resume.js';
import { RoomEventPublisher } from './room-event-publisher.js';
import { RoomHostGuard } from './room-host.guard.js';
import { RoomLifecycleService } from './room-lifecycle.service.js';
import { RoomLimits } from './room-limits.service.js';
import { RoomMemberGuard } from './room-member.guard.js';
import { RoomMembershipService } from './room-membership.service.js';
import { RoomTimelapseService } from './room-timelapse.service.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [EngineModule, InvitesModule, AuthModule, JournalModule],
  controllers: [RoomsController, InviteLinksController],
  providers: [
    RoomsService,
    RoomMembershipService,
    RoomLifecycleService,
    RoomClosureResume,
    RoomEventPublisher,
    RoomTimelapseService,
    RoomLimits,
    RoomMemberGuard,
    RoomHostGuard,
    AccountOnlyGuard,
  ],
  exports: [RoomsService, RoomLifecycleService],
})
export class RoomsModule {}

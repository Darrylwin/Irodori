import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { MaybeAuth } from '../../common/auth-context.js';
import type { AuthContext } from '../../common/auth-context.js';
import { OptionalAuth, Public } from '../../common/auth-mode.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type {
  AcceptedInviteDto,
  InvitePreviewDto,
} from '../../protocol/dto.js';
import { acceptInviteBodySchema } from '../../protocol/rooms.schemas.js';
import type { AcceptInviteBody } from '../../protocol/rooms.schemas.js';
import { RoomsService } from './rooms.service.js';

const MINUTE_MS = 60_000;

/** The routes of an invitation link: the token is the secret, no session is required. */
@Controller('invites')
export class InviteLinksController {
  constructor(private readonly rooms: RoomsService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @Get(':token')
  preview(@Param('token') token: string): Promise<InvitePreviewDto> {
    return this.rooms.invitePreview(token);
  }

  @OptionalAuth()
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @Post(':token/accept')
  accept(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(acceptInviteBodySchema)) body: AcceptInviteBody,
    @MaybeAuth() auth: AuthContext | undefined,
  ): Promise<AcceptedInviteDto> {
    return this.rooms.acceptInvite(token, body, auth);
  }
}

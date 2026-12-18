import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { ParticipantRole, ParticipantStatus } from '@prisma/client';
import type { AuthenticatedRequest } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';

export const ALLOW_LEFT_KEY = 'roomAccessAllowLeft';

/** The route is also open to a member who left (to come back, to read a result). */
export const AllowLeftMember = () => SetMetadata(ALLOW_LEFT_KEY, true);

/** What the member guard found about the caller in the room of the route. */
export interface Membership {
  participantId: string;
  roomId: string;
  role: ParticipantRole;
  status: ParticipantStatus;
}

export type RoomRequest = AuthenticatedRequest & { membership?: Membership };

export const CurrentMember = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Membership => {
    const membership = context
      .switchToHttp()
      .getRequest<RoomRequest>().membership;
    if (membership === undefined) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    return membership;
  },
);

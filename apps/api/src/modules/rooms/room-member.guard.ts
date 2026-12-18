import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { uuidParamSchema } from '../../protocol/rooms.schemas.js';
import { ALLOW_LEFT_KEY, type RoomRequest } from './room-access.js';

/**
 * The caller must be a participant of the room named by `:id`. The identity
 * comes from the token. An unknown room and a room of somebody else give the
 * same answer, so that rooms cannot be probed.
 */
@Injectable()
export class RoomMemberGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RoomRequest>();
    const { auth } = request;
    if (auth === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    // The guard runs before the pipes: the id is checked here too, an invalid
    // uuid would otherwise reach PostgreSQL.
    const roomId = uuidParamSchema.safeParse(request.params['id']);
    if (!roomId.success) {
      throw new AppError('VALIDATION_FAILED', 'Invalid request', {
        issues: [{ path: 'id', message: 'must be a UUID' }],
      });
    }

    const allowLeft =
      this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_LEFT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const participant = await this.prisma.roomParticipant.findUnique({
      where: {
        roomId_userId: { roomId: roomId.data, userId: auth.userId },
      },
      select: { id: true, role: true, status: true },
    });
    if (participant === null) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    if (participant.status === 'REMOVED') {
      throw new AppError(
        'REMOVED_FROM_ROOM',
        'You were removed from this room',
      );
    }
    if (participant.status === 'LEFT' && !allowLeft) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }

    request.membership = {
      participantId: participant.id,
      roomId: roomId.data,
      role: participant.role,
      status: participant.status,
    };
    return true;
  }
}

import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import type { RoomRequest } from './room-access.js';

/** Runs after RoomMemberGuard: `@UseGuards(RoomMemberGuard, RoomHostGuard)`. */
@Injectable()
export class RoomHostGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { membership } = context.switchToHttp().getRequest<RoomRequest>();
    if (membership === undefined) {
      throw new AppError('NOT_A_MEMBER', 'You are not a member of this room');
    }
    if (membership.role !== 'HOST') {
      throw new AppError('FORBIDDEN', 'Only the host can do this');
    }
    return true;
  }
}

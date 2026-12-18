import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';

/** Guests cannot use a room code: only accounts can. */
@Injectable()
export class AccountOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { auth } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (auth?.kind !== 'ACCOUNT') {
      throw new AppError('FORBIDDEN', 'This action requires an account');
    }
    return true;
  }
}

import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_MODE_KEY, type AuthMode } from '../../common/auth-mode.js';
import type { AuthenticatedRequest } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';
import { TokenService } from './token.service.js';

const BEARER = /^Bearer (\S+)$/i;

/**
 * Global guard: every route requires a valid access token unless it is marked
 * @Public() or @OptionalAuth(). Only HTTP is handled here: the Socket.IO
 * gateway verifies the token itself, once, in its handshake.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;

    const mode =
      this.reflector.getAllAndOverride<AuthMode | undefined>(AUTH_MODE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'required';
    if (mode === 'public') return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (header === undefined) {
      if (mode === 'optional') return true;
      throw new AppError('UNAUTHENTICATED', 'Missing bearer token');
    }

    const token = BEARER.exec(header)?.[1];
    if (token === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Malformed authorization header');
    }
    request.auth = await this.tokens.verifyAccessToken(token);
    return true;
  }
}

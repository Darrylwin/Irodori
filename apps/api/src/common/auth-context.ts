import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { UserKind } from '@prisma/client';
import type { Request } from 'express';
import { AppError } from './errors.js';

/** Identity of the caller, derived from the verified access token and never from a request body. */
export interface AuthContext {
  userId: string;
  kind: UserKind;
  sessionId: string;
}

export type AuthenticatedRequest = Request & { auth?: AuthContext };

function readAuth(context: ExecutionContext): AuthContext | undefined {
  return context.switchToHttp().getRequest<AuthenticatedRequest>().auth;
}

export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext => {
    const auth = readAuth(context);
    if (auth === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    return auth;
  },
);

/** For routes marked OptionalAuth. */
export const MaybeAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext | undefined =>
    readAuth(context),
);

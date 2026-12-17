import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { AuthContext } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { AuthResponse } from '../../protocol/dto.js';
import type { LoginBody, RegisterBody } from '../../protocol/auth.schemas.js';
import { toUserDto } from '../users/user.mapper.js';
import { UsersService } from '../users/users.service.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionService } from './session.service.js';
import { TokenService } from './token.service.js';
import { SessionDenylist } from '../../infra/redis/session-denylist.js';
import { LoginAttemptLimiter } from './login-attempt-limiter.js';

interface Issued {
  user: User;
  session: IssuedSession;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly passwords: PasswordService,
    private readonly loginAttempts: LoginAttemptLimiter,
    private readonly denylist: SessionDenylist,
  ) {}

  async createGuest(displayName: string): Promise<AuthResponse> {
    const issued = await this.prisma.$transaction(async (tx) => {
      const user = await this.users.createGuest(tx, displayName);
      const session = await this.sessions.create(tx, user.id, user.kind);
      return { user, session };
    });
    return this.respond(issued);
  }

  /**
   * Without a token: creates an account. With a guest token: the guest becomes
   * an account (same user row, same history).
   * ASSUMPTION: the guest session is replaced by a new one, because the device
   * token is stored hashed and cannot be given back to the client.
   * ASSUMPTION: displayName is required when no guest is upgraded.
   */
  async register(
    body: RegisterBody,
    auth: AuthContext | undefined,
  ): Promise<AuthResponse> {
    if (auth?.kind === 'ACCOUNT') {
      throw new AppError('FORBIDDEN', 'Already signed in with an account');
    }
    // Hashing is slow: it happens before, never inside, the transaction.
    const secretHash = await this.passwords.hash(body.password);

    if (auth === undefined) {
      const { displayName } = body;
      if (displayName === undefined) {
        throw new AppError(
          'VALIDATION_FAILED',
          'displayName is required without a guest session',
          { issues: [{ path: 'displayName', message: 'Required' }] },
        );
      }
      return this.respond(
        await this.translatingEmailConflict(() =>
          this.prisma.$transaction(async (tx) => {
            const user = await this.users.createAccount(tx, {
              email: body.email,
              displayName,
            });
            return this.attachPassword(tx, user, body.email, secretHash);
          }),
        ),
      );
    }

    const issued = await this.translatingEmailConflict(() =>
      this.prisma.$transaction(async (tx) => {
        const user = await this.users.upgradeGuest(tx, auth.userId, {
          email: body.email,
          ...(body.displayName === undefined
            ? {}
            : { displayName: body.displayName }),
        });
        await this.sessions.revoke(tx, auth.sessionId);
        return this.attachPassword(tx, user, body.email, secretHash);
      }),
    );
    // The guest access token must stop working too, not only its device token.
    await this.denylist.deny(auth.sessionId);
    return this.respond(issued);
  }

  async login(body: LoginBody, ip: string): Promise<AuthResponse> {
    await this.loginAttempts.assertAllowed(body.email, ip);

    const credential = await this.prisma.credential.findUnique({
      where: {
        provider_subject: { provider: 'PASSWORD', subject: body.email },
      },
      include: { user: true },
    });
    // One answer for "unknown e-mail" and "wrong password" (no enumeration),
    // and both count as a failure for the same reason.
    if (credential === null || credential.secretHash === null) {
      await this.passwords.spendVerificationTime(body.password);
      await this.loginAttempts.recordFailure(body.email, ip);
      throw new AppError('INVALID_CREDENTIALS', 'Invalid e-mail or password');
    }
    if (!(await this.passwords.verify(credential.secretHash, body.password))) {
      await this.loginAttempts.recordFailure(body.email, ip);
      throw new AppError('INVALID_CREDENTIALS', 'Invalid e-mail or password');
    }
    await this.loginAttempts.recordSuccess(body.email, ip);

    const now = new Date();
    await this.prisma.credential.update({
      where: { id: credential.id },
      data: { lastUsedAt: now },
    });
    await this.prisma.user.update({
      where: { id: credential.userId },
      data: { lastSeenAt: now },
    });
    const session = await this.sessions.create(
      this.prisma,
      credential.userId,
      credential.user.kind,
    );
    return this.respond({ user: credential.user, session });
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const {
      user,
      sessionId,
      refreshToken: rotated,
    } = await this.sessions.rotate(refreshToken);
    return this.respond({
      user,
      session: { sessionId, refreshToken: rotated },
    });
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    const sessionId = await this.sessions.revokeByToken(userId, refreshToken);
    if (sessionId !== undefined) {
      await this.denylist.deny(sessionId);
    }
  }

  private async attachPassword(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    user: User,
    email: string,
    secretHash: string,
  ): Promise<Issued> {
    await tx.credential.create({
      data: {
        userId: user.id,
        provider: 'PASSWORD',
        subject: email,
        secretHash,
      },
    });
    const session = await this.sessions.create(tx, user.id, user.kind);
    return { user, session };
  }

  private async translatingEmailConflict<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('EMAIL_TAKEN', 'This e-mail is already used');
      }
      throw error;
    }
  }

  private async respond({ user, session }: Issued): Promise<AuthResponse> {
    const access = await this.tokens.signAccessToken({
      userId: user.id,
      kind: user.kind,
      sessionId: session.sessionId,
    });
    return {
      user: toUserDto(user),
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: session.refreshToken,
    };
  }
}

import { Injectable } from '@nestjs/common';
import type { User, UserKind } from '@prisma/client';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../../common/errors.js';
import { sha256, sha256Hex } from '../../common/hash.js';
import { randomToken } from '../../common/ids.js';
import { ConfigService } from '../../config/config.service.js';
import type { DbClient } from '../../infra/prisma/db-client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { SessionDenylist } from '../../infra/redis/session-denylist.js';

const DAY_MS = 86_400_000;
const ROTATED_PREFIX = 'rotated:';

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
}

export interface RotatedSession extends IssuedSession {
  user: User;
}

const invalidRefreshToken = () =>
  new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token');

/**
 * A session is one device. Its token (the device token of a guest, the refresh
 * token of an account) is random, stored hashed only, and rotated at every use.
 * A token that was already rotated and comes back is a replay: the whole session
 * is revoked, because the token is in two hands.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly denylist: SessionDenylist,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(SessionService.name);
  }

  async create(
    db: DbClient,
    userId: string,
    kind: UserKind,
  ): Promise<IssuedSession> {
    const refreshToken = randomToken();
    const session = await db.session.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: this.expiryFor(kind, new Date()),
      },
      select: { id: true },
    });
    return { sessionId: session.id, refreshToken };
  }

  /**
   * Swaps the token for a new one. The swap is a compare and set on the old hash:
   * of two concurrent uses of the same token, exactly one wins and the session
   * is then revoked as compromised.
   */
  async rotate(refreshToken: string): Promise<RotatedSession> {
    const oldHash = sha256(refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: oldHash },
      include: { user: true },
    });
    if (session === null) throw await this.unknownTokenError(refreshToken);

    const now = new Date();
    if (session.revokedAt !== null || session.expiresAt <= now) {
      throw invalidRefreshToken();
    }

    // Written before the swap, so that no replay can slip between the two steps.
    // Same key and value on every attempt: writing it twice is harmless.
    await this.redis.client.set(
      this.rotatedKey(refreshToken),
      session.id,
      'EX',
      this.config.values.REFRESH_REUSE_WINDOW_S,
    );

    const newToken = randomToken();
    const { count } = await this.prisma.session.updateMany({
      where: { id: session.id, tokenHash: oldHash, revokedAt: null },
      data: {
        tokenHash: sha256(newToken),
        lastUsedAt: now,
        expiresAt: this.expiryFor(session.user.kind, now),
      },
    });
    if (count === 0) {
      // Lost the race against another use of the same token (or a concurrent
      // logout): either way nobody can be trusted with this session any more.
      await this.revokeCompromised(session.id);
      throw invalidRefreshToken();
    }
    await this.prisma.user.update({
      where: { id: session.userId },
      data: { lastSeenAt: now },
    });
    return {
      user: session.user,
      sessionId: session.id,
      refreshToken: newToken,
    };
  }

  revoke(db: DbClient, sessionId: string): Promise<unknown> {
    return db.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Logout: a user can only revoke his own sessions. Returns the id of the
   * revoked session, undefined when the token is unknown or already revoked.
   */
  async revokeByToken(
    userId: string,
    refreshToken: string,
  ): Promise<string | undefined> {
    const session = await this.prisma.session.findFirst({
      where: { userId, tokenHash: sha256(refreshToken), revokedAt: null },
      select: { id: true },
    });
    if (session === null) return undefined;
    await this.revoke(this.prisma, session.id);
    return session.id;
  }

  /** A token that matches no session is either garbage or an old, already rotated one. */
  private async unknownTokenError(refreshToken: string): Promise<AppError> {
    const sessionId = await this.redis.client.get(
      this.rotatedKey(refreshToken),
    );
    if (sessionId !== null) {
      await this.revokeCompromised(sessionId);
    }
    return invalidRefreshToken();
  }

  private async revokeCompromised(sessionId: string): Promise<void> {
    await this.revoke(this.prisma, sessionId);
    await this.denylist.deny(sessionId);
    this.logger.warn({ sessionId }, 'Refresh token replayed: session revoked');
  }

  private rotatedKey(refreshToken: string): string {
    return `${ROTATED_PREFIX}${sha256Hex(refreshToken)}`;
  }

  private expiryFor(kind: UserKind, from: Date): Date {
    const days =
      kind === 'ACCOUNT'
        ? this.config.values.SESSION_TTL_DAYS_ACCOUNT
        : this.config.values.SESSION_TTL_DAYS_GUEST;
    return new Date(from.getTime() + days * DAY_MS);
  }
}

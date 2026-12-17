import { Injectable } from '@nestjs/common';
import type { User, UserKind } from '@prisma/client';
import { sha256 } from '../../common/hash.js';
import { randomToken } from '../../common/ids.js';
import { AppError } from '../../common/errors.js';
import { ConfigService } from '../../config/config.service.js';
import type { DbClient } from '../../infra/prisma/db-client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

const DAY_MS = 86_400_000;

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
}

export interface RotatedSession extends IssuedSession {
  user: User;
}

/**
 * A session is one device. Its token (the device token of a guest, the refresh
 * token of an account) is random, stored hashed only, and rotated at every use.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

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
   * of two concurrent refreshes with the same token, exactly one wins.
   * Limit: reuse of an old token is refused but not detected as a theft (MVP).
   */
  async rotate(refreshToken: string): Promise<RotatedSession> {
    const oldHash = sha256(refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: oldHash },
      include: { user: true },
    });
    const now = new Date();
    if (
      session === null ||
      session.revokedAt !== null ||
      session.expiresAt <= now
    ) {
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token');
    }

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
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token');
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

  /** Logout: a user can only revoke his own sessions. Unknown tokens are ignored. */
  revokeByToken(userId: string, refreshToken: string): Promise<unknown> {
    return this.prisma.session.updateMany({
      where: { userId, tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private expiryFor(kind: UserKind, from: Date): Date {
    const days =
      kind === 'ACCOUNT'
        ? this.config.values.SESSION_TTL_DAYS_ACCOUNT
        : this.config.values.SESSION_TTL_DAYS_GUEST;
    return new Date(from.getTime() + days * DAY_MS);
  }
}

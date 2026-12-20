import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import { ANONYMIZED_DISPLAY_NAME } from '../../common/anonymized-display-name.js';
import { AppError } from '../../common/errors.js';
import type { DbClient } from '../../infra/prisma/db-client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { UserDto } from '../../protocol/dto.js';
import { toUserDto } from './user.mapper.js';
import { SessionDenylist } from '../../infra/redis/session-denylist.js';

export { ANONYMIZED_DISPLAY_NAME };

/** A user row is never deleted: rooms and the journal reference it. */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly denylist: SessionDenylist,
  ) {}

  createGuest(db: DbClient, displayName: string): Promise<User> {
    return db.user.create({ data: { kind: 'GUEST', displayName } });
  }

  createAccount(
    db: DbClient,
    input: { email: string; displayName: string },
  ): Promise<User> {
    return db.user.create({ data: { kind: 'ACCOUNT', ...input } });
  }

  /** A guest becomes an account: same row, so the history of rooms follows. */
  async upgradeGuest(
    db: DbClient,
    userId: string,
    input: { email: string; displayName?: string },
  ): Promise<User> {
    const { count } = await db.user.updateMany({
      where: { id: userId, kind: 'GUEST', anonymizedAt: null },
      data: {
        kind: 'ACCOUNT',
        email: input.email,
        upgradedAt: new Date(),
        ...(input.displayName === undefined
          ? {}
          : { displayName: input.displayName }),
      },
    });
    if (count === 0) {
      throw new AppError(
        'UNAUTHENTICATED',
        'The guest session is no longer valid',
      );
    }
    return db.user.findUniqueOrThrow({ where: { id: userId } });
  }

  async get(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user === null || user.anonymizedAt !== null) {
      throw new AppError('UNAUTHENTICATED', 'The user no longer exists');
    }
    return toUserDto(user);
  }

  async rename(userId: string, displayName: string): Promise<UserDto> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, anonymizedAt: null },
      data: { displayName },
    });
    if (count === 0) {
      throw new AppError('UNAUTHENTICATED', 'The user no longer exists');
    }
    return this.get(userId);
  }

  /** Account deletion: anonymized in place, login methods and devices removed. */
  async anonymize(userId: string): Promise<void> {
    // Redis first: if it fails nothing changed, if the database then fails the
    // user is merely signed out. Never the other way around (fail closed).
    const sessions = await this.prisma.session.findMany({
      where: { userId },
      select: { id: true },
    });
    await this.denylist.denyMany(sessions.map((session) => session.id));

    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { id: userId, anonymizedAt: null },
        data: {
          displayName: ANONYMIZED_DISPLAY_NAME,
          email: null,
          anonymizedAt: new Date(),
        },
      }),
      this.prisma.credential.deleteMany({ where: { userId } }),
      this.prisma.session.deleteMany({ where: { userId } }),
    ]);
  }
}

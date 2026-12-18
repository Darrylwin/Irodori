import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import { sha256 } from '../../common/hash.js';
import { randomToken } from '../../common/ids.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { InviteDto, InvitePreviewDto } from '../../protocol/dto.js';
import { toInviteDto } from './invite.mapper.js';

/** 16 random bytes give a 22 character base64url token (128 bits). */
const TOKEN_BYTES = 16;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const HOUR_MS = 3_600_000;

export interface ValidInvite {
  inviteId: string;
  roomId: string;
}

export interface CreateInviteInput {
  expiresInHours?: number;
  maxUses?: number;
}

/** One answer for unknown, malformed, expired, revoked and exhausted links. */
const invalidInvite = () =>
  new AppError('INVITE_INVALID', 'The invitation is not valid');

@Injectable()
export class InvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async create(
    roomId: string,
    createdById: string,
    input: CreateInviteInput,
  ): Promise<InviteDto> {
    const { INVITE_DEFAULT_TTL_H, INVITE_MAX_TTL_H, APP_DOMAIN } =
      this.config.values;
    const hours = input.expiresInHours ?? INVITE_DEFAULT_TTL_H;
    if (hours > INVITE_MAX_TTL_H) {
      throw new AppError('VALIDATION_FAILED', 'Invalid request', {
        issues: [
          {
            path: 'expiresInHours',
            message: `must not exceed ${INVITE_MAX_TTL_H}`,
          },
        ],
      });
    }

    const token = randomToken(TOKEN_BYTES);
    const invite = await this.prisma.roomInvite.create({
      data: {
        roomId,
        createdById,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + hours * HOUR_MS),
        maxUses: input.maxUses ?? null,
      },
    });
    return toInviteDto(invite, `https://${APP_DOMAIN}/i/${token}`);
  }

  async list(roomId: string): Promise<InviteDto[]> {
    const invites = await this.prisma.roomInvite.findMany({
      where: { roomId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return invites.map((invite) => toInviteDto(invite));
  }

  /** Idempotent: revoking a revoked invite succeeds. */
  async revoke(roomId: string, inviteId: string): Promise<void> {
    const invite = await this.prisma.roomInvite.findFirst({
      where: { id: inviteId, roomId },
      select: { id: true, revokedAt: true },
    });
    if (invite === null) {
      throw new AppError('NOT_FOUND', 'The invitation does not exist');
    }
    if (invite.revokedAt === null) {
      await this.prisma.roomInvite.updateMany({
        where: { id: invite.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async findValid(token: string): Promise<ValidInvite> {
    const invite = await this.lookup(token);
    return { inviteId: invite.id, roomId: invite.roomId };
  }

  // ASSUMPTION: memberCount counts the ACTIVE humans (the bot has no seat).
  async preview(token: string): Promise<InvitePreviewDto> {
    const invite = await this.lookup(token);
    const memberCount = await this.prisma.roomParticipant.count({
      where: { roomId: invite.roomId, kind: 'HUMAN', status: 'ACTIVE' },
    });
    return {
      puzzleTitle: invite.room.puzzle.title,
      memberCount,
      maxPlayers: invite.room.maxPlayers,
      status: invite.room.status,
    };
  }

  private async lookup(token: string) {
    if (!TOKEN_PATTERN.test(token)) throw invalidInvite();
    const invite = await this.prisma.roomInvite.findUnique({
      where: { tokenHash: sha256(token) },
      include: {
        room: {
          select: {
            status: true,
            maxPlayers: true,
            puzzle: { select: { title: true } },
          },
        },
      },
    });
    if (
      invite === null ||
      invite.revokedAt !== null ||
      invite.expiresAt <= new Date() ||
      (invite.maxUses !== null && invite.useCount >= invite.maxUses)
    ) {
      throw invalidInvite();
    }
    return invite;
  }
}

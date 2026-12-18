import type { RoomInvite } from '@prisma/client';
import type { InviteDto } from '../../protocol/dto.js';

/** The url is given only when the invite has just been created. */
export function toInviteDto(invite: RoomInvite, url?: string): InviteDto {
  return {
    id: invite.id,
    ...(url === undefined ? {} : { url }),
    expiresAt: invite.expiresAt.toISOString(),
    revokedAt: invite.revokedAt?.toISOString() ?? null,
    maxUses: invite.maxUses,
    useCount: invite.useCount,
    createdAt: invite.createdAt.toISOString(),
  };
}

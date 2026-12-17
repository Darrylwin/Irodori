import type { User } from '@prisma/client';
import type { UserDto } from '../../protocol/dto.js';

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    kind: user.kind,
    displayName: user.displayName,
    email: user.email,
  };
}

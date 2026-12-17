import { randomBytes } from 'node:crypto';

/** Cryptographically random token, base64url without padding (32 bytes give 43 characters). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

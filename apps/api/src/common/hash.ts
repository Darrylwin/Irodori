import { createHash } from 'node:crypto';

/** Raw SHA-256, the form stored in the `bytea` token columns. */
export function sha256(value: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(value).digest());
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

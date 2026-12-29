// Same rule as the application (invite_link.dart).
const token = /^[A-Za-z0-9_-]{1,64}$/;

/** The link that opens the application, or null for a malformed token. */
export function appInviteLink(value: string): string | null {
  return token.test(value) ? `irodori://i/${value}` : null;
}

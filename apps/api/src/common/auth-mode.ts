import { SetMetadata } from '@nestjs/common';

export const AUTH_MODE_KEY = 'authMode';

/**
 * required: a valid bearer token is mandatory (default, every route).
 * public: no authentication, a token is ignored.
 * optional: no token is fine, but a token that is present must be valid.
 */
export type AuthMode = 'required' | 'public' | 'optional';

export const Public = () =>
  SetMetadata(AUTH_MODE_KEY, 'public' satisfies AuthMode);
export const OptionalAuth = () =>
  SetMetadata(AUTH_MODE_KEY, 'optional' satisfies AuthMode);

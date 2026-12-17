import {
  levelForStatus,
  sanitizeUrl,
  serializeRequest,
  serializeResponse,
} from './logging.js';

describe('sanitizeUrl', () => {
  it('drops the query string', () => {
    expect(sanitizeUrl('/v1/puzzles?tag=animal&token=abc')).toBe('/v1/puzzles');
  });

  it('masks the token of an invite', () => {
    expect(sanitizeUrl('/v1/invites/AbC123_-xyz/accept')).toBe(
      '/v1/invites/:token/accept',
    );
    expect(sanitizeUrl('/v1/invites/AbC123_-xyz')).toBe('/v1/invites/:token');
  });

  it('leaves other paths untouched', () => {
    expect(sanitizeUrl('/v1/rooms/abc/members')).toBe('/v1/rooms/abc/members');
  });

  it('handles a missing url', () => {
    expect(sanitizeUrl(undefined)).toBe('');
  });
});

describe('levelForStatus', () => {
  it.each([
    [200, undefined, 'info'],
    [204, undefined, 'info'],
    [400, undefined, 'warn'],
    [429, undefined, 'warn'],
    [500, undefined, 'error'],
    [200, new Error('boom'), 'error'],
  ] as const)('status %i with error %j is %s', (status, error, expected) => {
    expect(levelForStatus(status, error)).toBe(expected);
  });
});

describe('serializers', () => {
  it('keep only the id, method and path of a request', () => {
    const serialized = serializeRequest({
      id: 'r1',
      method: 'POST',
      url: '/v1/auth/login?x=1',
      // @ts-expect-error: the real serialized request carries more than the whitelist
      headers: { authorization: 'Bearer secret' },
      remoteAddress: '::1',
    });
    expect(serialized).toEqual({
      id: 'r1',
      method: 'POST',
      url: '/v1/auth/login',
    });
  });

  it('keep only the status of a response', () => {
    expect(serializeResponse({ statusCode: 400 })).toEqual({ statusCode: 400 });
  });
});

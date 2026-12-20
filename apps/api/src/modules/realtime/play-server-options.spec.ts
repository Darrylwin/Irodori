import { playServerOptions } from './play-server-options.js';

describe('playServerOptions', () => {
  it('is websocket only, with the ping and the size limits of the protocol', () => {
    expect(playServerOptions({ CORS_ORIGINS: [] })).toEqual({
      transports: ['websocket'],
      pingInterval: 10_000,
      pingTimeout: 10_000,
      maxHttpBufferSize: 65_536,
    });
  });

  it('allows only the configured origins', () => {
    expect(
      playServerOptions({ CORS_ORIGINS: ['https://a.test'] }).cors,
    ).toEqual({ origin: ['https://a.test'] });
  });

  it('never turns connection state recovery on', () => {
    expect(playServerOptions({ CORS_ORIGINS: [] })).not.toHaveProperty(
      'connectionStateRecovery',
    );
  });
});

import type { ServerOptions } from 'socket.io';

export const PING_INTERVAL_MS = 10_000;
export const PING_TIMEOUT_MS = 10_000;
export const MAX_BUFFER_BYTES = 64 * 1024;

/**
 * Socket.IO options of the real time server: websocket only, a message of at
 * most 64 KB, and no connection state recovery (the client resynchronises
 * with room.join, see the protocol).
 * ASSUMPTION: CORS only matters to browsers. Without CORS_ORIGINS no origin is
 * allowed, the mobile client sends no Origin header.
 */
export function playServerOptions(config: {
  CORS_ORIGINS: readonly string[];
}): Partial<ServerOptions> {
  return {
    transports: ['websocket'],
    pingInterval: PING_INTERVAL_MS,
    pingTimeout: PING_TIMEOUT_MS,
    maxHttpBufferSize: MAX_BUFFER_BYTES,
    ...(config.CORS_ORIGINS.length > 0
      ? { cors: { origin: Array.from(config.CORS_ORIGINS) } }
      : {}),
  };
}

import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';
import type { AppConfig } from '../../config/env.schema.js';
import { playServerOptions } from './play-server-options.js';

/** Applies the options of the real time server, read from the configuration. */
export class PlayIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly config: AppConfig,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    // @ts-ignore
    return super.createIOServer(port, {
      ...options,
      ...playServerOptions(this.config),
    });
  }
}

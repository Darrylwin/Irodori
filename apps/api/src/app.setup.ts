import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ConfigService } from './config/config.service.js';
import { PlayIoAdapter } from './modules/realtime/play-io.adapter.js';

export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService).values;
  const { CORS_ORIGINS, TRUST_PROXY } = config;

  // Without this, req.ip is the address of the proxy and every client shares one rate limit.
  app.set('trust proxy', TRUST_PROXY);
  app.use(helmet());
  if (CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: CORS_ORIGINS });
  }
  app.useWebSocketAdapter(new PlayIoAdapter(app, config));
  app.setGlobalPrefix('v1', { exclude: ['health', 'health/ready'] });
  // SIGTERM: Nest runs onModuleDestroy hooks (Prisma and Redis are closed cleanly).
  app.enableShutdownHooks();
}

import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ConfigService } from './config/config.service.js';

export function configureApp(app: NestExpressApplication): void {
  const { CORS_ORIGINS, TRUST_PROXY } = app.get(ConfigService).values;

  // Without this, req.ip is the address of the proxy and every client shares one rate limit.
  app.set('trust proxy', TRUST_PROXY);
  app.use(helmet());
  if (CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: CORS_ORIGINS });
  }
  app.setGlobalPrefix('v1', { exclude: ['health', 'health/ready'] });
  // SIGTERM: Nest runs onModuleDestroy hooks (Prisma and Redis are closed cleanly).
  app.enableShutdownHooks();
}

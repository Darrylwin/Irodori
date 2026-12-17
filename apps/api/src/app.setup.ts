import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { ConfigService } from './config/config.service.js';

export function configureApp(app: INestApplication): void {
  const { CORS_ORIGINS } = app.get(ConfigService).values;

  app.use(helmet());
  if (CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: CORS_ORIGINS });
  }
  app.setGlobalPrefix('v1', { exclude: ['health', 'health/ready'] });
  // SIGTERM: Nest runs onModuleDestroy hooks (Prisma and Redis are closed cleanly).
  app.enableShutdownHooks();
}

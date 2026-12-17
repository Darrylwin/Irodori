import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { ConfigService } from './config/config.service.js';

// Local development only: containers and hosts provide the variables directly.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);
  const { PORT, CORS_ORIGINS } = app.get(ConfigService).values;

  app.use(helmet());
  if (CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: CORS_ORIGINS });
  }
  app.setGlobalPrefix('v1', { exclude: ['health', 'health/ready'] });
  // SIGTERM: Nest runs onModuleDestroy hooks (Prisma and Redis are closed cleanly).
  app.enableShutdownHooks();

  // A process in an unknown state must not keep serving: log, then stop.
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
    process.exit(1);
  });
  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception');
    process.exit(1);
  });

  await app.listen(PORT);
  logger.log(`Irodori API listening on port ${PORT}`);
}

try {
  await bootstrap();
} catch (err) {
  // The logger may not exist yet (invalid configuration, unreachable database).
  console.error('Startup failed', err);
  process.exit(1);
}

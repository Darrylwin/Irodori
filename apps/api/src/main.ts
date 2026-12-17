import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { ConfigService } from './config/config.service.js';
import { NestExpressApplication } from '@nestjs/platform-express';

// Local development only: containers and hosts provide the variables directly.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  const logger = app.get(Logger);
  app.useLogger(logger);
  configureApp(app);

  // A process in an unknown state must not keep serving: log, then stop.
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
    process.exit(1);
  });
  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception');
    process.exit(1);
  });

  const { PORT } = app.get(ConfigService).values;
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

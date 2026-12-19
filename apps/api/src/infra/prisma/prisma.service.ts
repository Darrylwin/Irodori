import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { ConfigService } from '../../config/config.service.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  constructor(config: ConfigService) {
    super({ datasourceUrl: config.values.DATABASE_URL });
  }

  async onModuleInit(): Promise<void> {
    // Fail fast: a server that cannot reach its database must not start.
    await this.$connect();
  }

  /**
   * Closed in the last shutdown phase: the journal drains its streams to
   * PostgreSQL in beforeApplicationShutdown, which runs before this hook.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}

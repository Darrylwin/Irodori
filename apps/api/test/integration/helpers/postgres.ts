import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

const API_ROOT = join(import.meta.dirname, '..', '..', '..');

export interface TestDatabase {
  url: string;
  prisma: PrismaClient;
  stop(): Promise<void>;
}

/**
 * Starts a throwaway PostgreSQL and applies the real migrations on it.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer('postgres:17').start();
  const url = container.getConnectionUri();

  execSync('npx prisma migrate deploy', {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });

  const prisma = new PrismaClient({ datasourceUrl: url });
  await prisma.$connect();

  return {
    url,
    prisma,
    async stop() {
      await prisma.$disconnect();
      await container.stop();
    },
  };
}

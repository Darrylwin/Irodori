import type { Prisma, PrismaClient } from '@prisma/client';

/** Either the client or the client of an interactive transaction. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

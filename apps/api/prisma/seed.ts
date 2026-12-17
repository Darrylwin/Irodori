import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { loadPuzzles } from '../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../src/modules/puzzles/puzzle-seed.js';

const prisma = new PrismaClient();

try {
  const puzzles = await loadPuzzles(
    join(import.meta.dirname, '..', 'content', 'puzzles'),
  );
  const reports = await seedPuzzles(prisma, puzzles);
  for (const report of reports) {
    console.log(`${report.outcome.padEnd(9)} ${report.slug}@${report.version}`);
  }
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

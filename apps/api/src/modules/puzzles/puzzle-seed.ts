import type { PrismaClient } from '@prisma/client';
import type { CompiledPuzzle } from './puzzle-compiler.js';
import { PuzzleContentError } from './puzzle-content-error.js';

export type SeedOutcome = 'created' | 'unchanged';

export interface SeedReport {
  slug: string;
  version: number;
  outcome: SeedOutcome;
}

/**
 * Idempotent catalogue seed. A published puzzle is immutable:
 * changing its playable content means publishing a new version.
 * ASSUMPTION: a stored (slug, version) with a different hash is an error whatever
 * its status, not only when it is published. Seeding never leaves a DRAFT behind
 * (creation and publication share one transaction), so a stored draft can only
 * come from a manual insert, which deserves a loud failure as well.
 */
export async function seedPuzzles(
  prisma: PrismaClient,
  puzzles: readonly CompiledPuzzle[],
): Promise<SeedReport[]> {
  const reports: SeedReport[] = [];
  for (const puzzle of puzzles) {
    reports.push(await seedOne(prisma, puzzle));
  }
  return reports;
}

async function seedOne(
  prisma: PrismaClient,
  puzzle: CompiledPuzzle,
): Promise<SeedReport> {
  const { slug, version } = puzzle;
  const identity = `${slug}@${version}`;

  const existing = await prisma.puzzle.findUnique({
    where: { slug_version: { slug, version } },
    select: { contentHash: true, status: true },
  });
  if (existing) {
    if (existing.contentHash === puzzle.contentHash) {
      return { slug, version, outcome: 'unchanged' };
    }
    throw new PuzzleContentError(
      `${identity} already exists (${existing.status}) with a different content: publish a new version`,
    );
  }

  const sameContent = await prisma.puzzle.findUnique({
    where: { contentHash: puzzle.contentHash },
    select: { slug: true, version: true },
  });
  if (sameContent) {
    throw new PuzzleContentError(
      `${identity} has the same content as ${sameContent.slug}@${sameContent.version}`,
    );
  }

  // The database trigger refuses to publish a puzzle whose palette is incomplete,
  // so the palette is inserted before the status change, in the same transaction.
  await prisma.$transaction(async (tx) => {
    const created = await tx.puzzle.create({
      data: {
        slug,
        version,
        title: puzzle.title,
        description: puzzle.description,
        tags: puzzle.tags,
        difficulty: puzzle.difficulty,
        width: puzzle.width,
        height: puzzle.height,
        colorCount: puzzle.colorCount,
        paintableCells: puzzle.paintableCells,
        targetGrid: puzzle.targetGrid,
        contentHash: puzzle.contentHash,
        author: puzzle.author,
        license: puzzle.license,
        licenseUrl: puzzle.licenseUrl,
        sourceUrl: puzzle.sourceUrl,
        attribution: puzzle.attribution,
        status: 'DRAFT',
      },
      select: { id: true },
    });
    await tx.puzzleColor.createMany({
      data: puzzle.palette.map((color) => ({ puzzleId: created.id, ...color })),
    });
    await tx.puzzle.update({
      where: { id: created.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
  });

  return { slug, version, outcome: 'created' };
}

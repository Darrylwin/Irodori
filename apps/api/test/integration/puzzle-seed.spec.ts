import { join } from 'node:path';
import { compilePuzzle } from '../../src/modules/puzzles/puzzle-compiler.js';
import { PuzzleContentError } from '../../src/modules/puzzles/puzzle-content-error.js';
import { puzzleFileSchema } from '../../src/modules/puzzles/puzzle-file.schema.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

const sampleFile = {
  slug: 'disque-test',
  version: 1,
  title: 'Disque',
  difficulty: 1,
  author: 'Projet',
  license: 'ORIGINAL',
  palette: [
    { number: 1, hex: '#E63946', label: 'Rouge' },
    { number: 2, hex: '#F1FAEE', label: 'Crème' },
    { number: 3, hex: '#1D3557', label: 'Bleu nuit' },
  ],
  rows: [
    '00111100',
    '01222210',
    '12233221',
    '12333321',
    '12333321',
    '12233221',
    '01222210',
    '00111100',
  ],
};

const compile = (overrides: Record<string, unknown> = {}) =>
  compilePuzzle(puzzleFileSchema.parse({ ...sampleFile, ...overrides }));

// Same slug and version as the sample, but one cell differs.
const changedRows = sampleFile.rows.map((row, y) =>
  y === 3 ? '12333121' : row,
);

let db: TestDatabase;

beforeAll(async () => {
  db = await startTestDatabase();
});

afterAll(async () => {
  await db.stop();
});

beforeEach(async () => {
  // TRUNCATE does not fire the row level triggers that protect published puzzles.
  await db.prisma.$executeRaw`TRUNCATE TABLE puzzles CASCADE`;
});

describe('seedPuzzles', () => {
  it('publishes a puzzle with its computed fields and its palette', async () => {
    const puzzle = compile();
    const reports = await seedPuzzles(db.prisma, [puzzle]);
    expect(reports).toEqual([
      { slug: 'disque-test', version: 1, outcome: 'created' },
    ]);

    const row = await db.prisma.puzzle.findUniqueOrThrow({
      where: { slug_version: { slug: 'disque-test', version: 1 } },
      include: { colors: { orderBy: { number: 'asc' } } },
    });
    expect(row.status).toBe('PUBLISHED');
    expect(row.publishedAt).not.toBeNull();
    expect(row.width).toBe(8);
    expect(row.height).toBe(8);
    expect(row.paintableCells).toBe(52);
    expect(row.colorCount).toBe(3);
    expect(row.contentHash).toBe(puzzle.contentHash);
    expect(row.colors.map((color) => color.number)).toEqual([1, 2, 3]);
  });

  it('is idempotent', async () => {
    const puzzle = compile();
    await seedPuzzles(db.prisma, [puzzle]);
    const second = await seedPuzzles(db.prisma, [puzzle]);

    expect(second).toEqual([
      { slug: 'disque-test', version: 1, outcome: 'unchanged' },
    ]);
    expect(await db.prisma.puzzle.count()).toBe(1);
    expect(await db.prisma.puzzleColor.count()).toBe(3);
  });

  it('refuses to change the content of a published puzzle', async () => {
    const original = compile();
    await seedPuzzles(db.prisma, [original]);

    await expect(
      seedPuzzles(db.prisma, [compile({ rows: changedRows })]),
    ).rejects.toThrow(PuzzleContentError);
    const row = await db.prisma.puzzle.findUniqueOrThrow({
      where: { slug_version: { slug: 'disque-test', version: 1 } },
    });
    expect(row.contentHash).toBe(original.contentHash);
  });

  it('publishes a new version next to the previous one', async () => {
    await seedPuzzles(db.prisma, [compile()]);
    const reports = await seedPuzzles(db.prisma, [
      compile({ version: 2, rows: changedRows }),
    ]);

    expect(reports).toEqual([
      { slug: 'disque-test', version: 2, outcome: 'created' },
    ]);
    expect(await db.prisma.puzzle.count()).toBe(2);
  });

  it('refuses the same content under another slug', async () => {
    await seedPuzzles(db.prisma, [compile()]);
    await expect(
      seedPuzzles(db.prisma, [compile({ slug: 'disque-bis' })]),
    ).rejects.toThrow(/same content/);
    expect(await db.prisma.puzzle.count()).toBe(1);
  });

  it('seeds the shipped catalogue, then finds it unchanged', async () => {
    const catalogue = await loadPuzzles(
      join(import.meta.dirname, '..', '..', 'content', 'puzzles'),
    );

    const first = await seedPuzzles(db.prisma, catalogue);
    expect(first.every((report) => report.outcome === 'created')).toBe(true);
    expect(
      await db.prisma.puzzle.count({ where: { status: 'PUBLISHED' } }),
    ).toBe(catalogue.length);

    const second = await seedPuzzles(db.prisma, catalogue);
    expect(second.every((report) => report.outcome === 'unchanged')).toBe(true);
  });
});

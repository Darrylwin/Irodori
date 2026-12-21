import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import request from 'supertest';
import { z } from 'zod';
import { decodeGrid } from '../../src/common/grid-codec.js';
import type { CompiledPuzzle } from '../../src/modules/puzzles/puzzle-compiler.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');
const PASSWORD = 'correct horse battery';

// Strict on purpose: a field that the API should not expose fails the parse.
const puzzleSchema = z.strictObject({
  id: z.string(),
  slug: z.string(),
  version: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  tags: z.array(z.string()),
  difficulty: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  colorCount: z.number().int(),
  paintableCells: z.number().int(),
  palette: z.array(
    z.strictObject({
      number: z.number().int(),
      hex: z.string(),
      label: z.string().nullable(),
    }),
  ),
  targetGrid: z.string(),
  author: z.string(),
  license: z.string(),
  licenseUrl: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  attribution: z.string().nullable(),
});
const listSchema = z.strictObject({ items: z.array(puzzleSchema) });
const authSchema = z.object({ accessToken: z.string() });
const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

type Status = 'DRAFT' | 'PUBLISHED' | 'RETIRED';

interface ExtraPuzzle {
  slug?: string;
  version?: number;
  title?: string;
  difficulty?: number;
  tags?: string[];
  colorCount?: number;
  /** Order in which the palette rows are inserted. */
  paletteOrder?: number[];
  status?: Status;
}

let db: TestDatabase;
let testApp: TestApp;
let catalogue: CompiledPuzzle[] = [];
let token = '';
let counter = 0;

const api = () => request(testApp.app.getHttpServer());
const errorCode = (body: unknown) => errorSchema.parse(body).error.code;
const byName = (a: string, b: string) => a.localeCompare(b);

async function guestToken(): Promise<string> {
  const response = await api()
    .post('/v1/auth/guest')
    .send({ displayName: 'Alice' })
    .expect(201);
  return authSchema.parse(response.body).accessToken;
}

async function accountToken(): Promise<string> {
  const response = await api()
    .post('/v1/auth/register')
    .send({
      email: 'bob@example.com',
      password: PASSWORD,
      displayName: 'Bob',
    })
    .expect(201);
  return authSchema.parse(response.body).accessToken;
}

const listRequest = (query = '', bearer = token) =>
  api().get(`/v1/puzzles${query}`).set('Authorization', `Bearer ${bearer}`);

const getRequest = (id: string, bearer = token) =>
  api().get(`/v1/puzzles/${id}`).set('Authorization', `Bearer ${bearer}`);

async function listItems(query = '') {
  const response = await listRequest(query).expect(200);
  return listSchema.parse(response.body).items;
}

const identities = (items: readonly { slug: string; version: number }[]) =>
  items.map((item) => `${item.slug}@${item.version}`);

const sortedIdentities = (
  items: readonly { slug: string; version: number }[],
) => identities(items).sort(byName);

/** The identities that the shipped catalogue holds, plus the ones that a test added, sorted. */
const expectedIdentities = (
  keep: (puzzle: CompiledPuzzle) => boolean = () => true,
  extra: string[] = [],
) =>
  [
    ...catalogue
      .filter(keep)
      .map((puzzle) => `${puzzle.slug}@${puzzle.version}`),
    ...extra,
  ].sort(byName);

/**
 * Builds a puzzle with the same sequence as the seed: a DRAFT, its complete
 * palette, then the status change. Its content hash is random, so that two
 * test puzzles never share a content.
 */
async function insertPuzzle(options: ExtraPuzzle = {}): Promise<string> {
  counter += 1;
  const status = options.status ?? 'PUBLISHED';
  const colorCount = options.colorCount ?? 2;
  const created = await testApp.prisma.puzzle.create({
    data: {
      slug: options.slug ?? `extra-${counter}`,
      version: options.version ?? 1,
      title: options.title ?? `Extra ${counter}`,
      difficulty: options.difficulty ?? 2,
      tags: options.tags ?? [],
      width: 8,
      height: 8,
      colorCount,
      paintableCells: 64,
      targetGrid: '1'.repeat(64),
      contentHash: randomBytes(32).toString('hex'),
      author: 'Test',
      license: 'ORIGINAL',
      status: 'DRAFT',
    },
    select: { id: true },
  });
  const numbers =
    options.paletteOrder ??
    Array.from({ length: colorCount }, (_, index) => index + 1);
  await testApp.prisma.puzzleColor.createMany({
    data: numbers.map((number) => ({
      puzzleId: created.id,
      number,
      hex: `#${number.toString(16).padStart(2, '0').toUpperCase()}0000`,
      label: `Color ${number}`,
    })),
  });
  if (status !== 'DRAFT') {
    await testApp.prisma.puzzle.update({
      where: { id: created.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
  }
  if (status === 'RETIRED') {
    await testApp.prisma.puzzle.update({
      where: { id: created.id },
      data: { status: 'RETIRED', retiredAt: new Date() },
    });
  }
  return created.id;
}

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  catalogue = await loadPuzzles(CONTENT_DIR);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  // TRUNCATE does not fire the row level triggers that protect published puzzles.
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, catalogue);
  token = await guestToken();
});

describe('GET /v1/puzzles', () => {
  it('lists the seeded catalogue with the public fields only', async () => {
    const items = await listItems();
    expect(sortedIdentities(items)).toEqual(expectedIdentities());

    const disk = items.find((item) => item.slug === 'disque-test');
    expect(disk).toMatchObject({
      version: 1,
      title: 'Disque d’essai',
      difficulty: 1,
      width: 8,
      height: 8,
      colorCount: 3,
      paintableCells: 52,
      author: 'Projet Irodori',
      license: 'ORIGINAL',
      licenseUrl: null,
      sourceUrl: null,
      attribution: null,
      tags: ['test', 'forme'],
      palette: [
        { number: 1, hex: '#E63946', label: 'Rouge' },
        { number: 2, hex: '#F1FAEE', label: 'Crème' },
        { number: 3, hex: '#1D3557', label: 'Bleu nuit' },
      ],
    });
  });

  it('serves a target grid that the codec decodes, of width * height cells', async () => {
    for (const item of await listItems()) {
      expect(item.targetGrid).toHaveLength(item.width * item.height);
      const cells = decodeGrid(item.targetGrid);
      expect(cells).toHaveLength(item.width * item.height);
      expect(cells.filter((cell) => cell !== 0)).toHaveLength(
        item.paintableCells,
      );
    }
  });

  it('never lists a DRAFT or a RETIRED puzzle', async () => {
    await insertPuzzle({ slug: 'visible', status: 'PUBLISHED' });
    await insertPuzzle({ slug: 'hidden-draft', status: 'DRAFT' });
    await insertPuzzle({ slug: 'hidden-retired', status: 'RETIRED' });

    const slugs = (await listItems()).map((item) => item.slug);
    expect(slugs).toContain('visible');
    expect(slugs).not.toContain('hidden-draft');
    expect(slugs).not.toContain('hidden-retired');
    expect(slugs).toHaveLength(catalogue.length + 1);
  });

  it('orders by difficulty, then title, then slug, then version', async () => {
    await insertPuzzle({ slug: 'order-c', title: 'Beta', difficulty: 3 });
    await insertPuzzle({ slug: 'order-b', title: 'Alpha', difficulty: 3 });
    await insertPuzzle({ slug: 'order-a', title: 'Alpha', difficulty: 3 });
    await insertPuzzle({
      slug: 'order-a',
      version: 2,
      title: 'Alpha',
      difficulty: 3,
    });
    await insertPuzzle({ slug: 'order-z', title: 'Zulu', difficulty: 2 });

    const mine = identities(await listItems()).filter((identity) =>
      identity.startsWith('order-'),
    );
    expect(mine).toEqual([
      'order-z@1',
      'order-a@1',
      'order-a@2',
      'order-b@1',
      'order-c@1',
    ]);
  });

  it('sorts the palette by number whatever the insertion order', async () => {
    await insertPuzzle({
      slug: 'palette-order',
      colorCount: 3,
      paletteOrder: [3, 1, 2],
    });
    const item = (await listItems()).find(
      (candidate) => candidate.slug === 'palette-order',
    );
    expect(item?.palette.map((color) => color.number)).toEqual([1, 2, 3]);
  });

  it('filters by difficulty', async () => {
    await insertPuzzle({ slug: 'easy-two', difficulty: 2 });
    await insertPuzzle({ slug: 'hard-four', difficulty: 4 });

    const ofDifficulty = (level: number, extra: string[] = []) =>
      expectedIdentities((puzzle) => puzzle.difficulty === level, extra);
    expect(sortedIdentities(await listItems('?difficulty=1'))).toEqual(
      ofDifficulty(1),
    );
    expect(sortedIdentities(await listItems('?difficulty=2'))).toEqual(
      ofDifficulty(2, ['easy-two@1']),
    );
    expect(sortedIdentities(await listItems('?difficulty=4'))).toEqual(
      ofDifficulty(4, ['hard-four@1']),
    );
    expect(sortedIdentities(await listItems('?difficulty=5'))).toEqual(
      ofDifficulty(5),
    );
  });

  it('filters by tag, exactly and with the case of the tag', async () => {
    await insertPuzzle({
      slug: 'fox',
      difficulty: 2,
      tags: ['tagtest-animal', 'tagtest-nature'],
    });
    await insertPuzzle({
      slug: 'owl',
      difficulty: 3,
      tags: ['tagtest-animal'],
    });

    expect(identities(await listItems('?tag=tagtest-animal'))).toEqual([
      'fox@1',
      'owl@1',
    ]);
    expect(identities(await listItems('?tag=tagtest-nature'))).toEqual([
      'fox@1',
    ]);
    expect(sortedIdentities(await listItems('?tag=forme'))).toEqual(
      expectedIdentities((puzzle) => puzzle.tags.includes('forme')),
    );
    expect(await listItems('?tag=Tagtest-animal')).toEqual([]);
    expect(await listItems('?tag=tagtest-ani')).toEqual([]);
  });

  it('filters by a tag that holds accents', async () => {
    const response = await listRequest('').query({ tag: 'icône' }).expect(200);
    expect(sortedIdentities(listSchema.parse(response.body).items)).toEqual(
      expectedIdentities((puzzle) => puzzle.tags.includes('icône')),
    );
  });

  it('combines the two filters', async () => {
    await insertPuzzle({
      slug: 'fox',
      difficulty: 2,
      tags: ['tagtest-animal'],
    });
    await insertPuzzle({
      slug: 'owl',
      difficulty: 3,
      tags: ['tagtest-animal'],
    });

    expect(
      identities(await listItems('?difficulty=2&tag=tagtest-animal')),
    ).toEqual(['fox@1']);
    expect(await listItems('?difficulty=1&tag=tagtest-animal')).toEqual([]);
  });

  it('answers 200 and an empty list when nothing matches', async () => {
    const response = await listRequest('?tag=absent').expect(200);
    expect(response.body).toEqual({ items: [] });
  });

  it.each([
    'difficulty=0',
    'difficulty=6',
    'difficulty=abc',
    'difficulty=1.5',
    'difficulty=',
    'difficulty=1&difficulty=2',
    'tag=',
    `tag=${'x'.repeat(33)}`,
    'tag=a&tag=b',
    'foo=1',
  ])('refuses the query "%s"', async (query) => {
    const response = await listRequest(`?${query}`).expect(400);
    expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
  });

  it('requires authentication', async () => {
    const response = await api().get('/v1/puzzles').expect(401);
    expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
  });

  it('is open to a guest and to an account', async () => {
    const asAccount = await accountToken();
    for (const bearer of [token, asAccount]) {
      const response = await listRequest('', bearer).expect(200);
      expect(listSchema.parse(response.body).items).toHaveLength(
        catalogue.length,
      );
    }
  });
});

describe('GET /v1/puzzles/:id', () => {
  it('returns the same puzzle as the list', async () => {
    const [first] = await listItems();
    expect(first).toBeDefined();
    const response = await getRequest(first?.id ?? '').expect(200);
    expect(puzzleSchema.parse(response.body)).toEqual(first);
  });

  it('returns a published puzzle with its palette sorted', async () => {
    const id = await insertPuzzle({
      slug: 'detail',
      colorCount: 3,
      paletteOrder: [2, 3, 1],
    });
    const response = await getRequest(id).expect(200);
    const puzzle = puzzleSchema.parse(response.body);
    expect(puzzle.id).toBe(id);
    expect(puzzle.palette.map((color) => color.number)).toEqual([1, 2, 3]);
  });

  it('answers NOT_FOUND, with the same body, for an unknown, a DRAFT and a RETIRED puzzle', async () => {
    const draft = await insertPuzzle({ status: 'DRAFT' });
    const retired = await insertPuzzle({ status: 'RETIRED' });

    const bodies: unknown[] = [];
    for (const id of [randomUUID(), draft, retired]) {
      const response = await getRequest(id).expect(404);
      expect(errorCode(response.body)).toBe('NOT_FOUND');
      bodies.push(response.body);
    }
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it.each(['not-a-uuid', '123', 'x'.repeat(40)])(
    'refuses the id %j',
    async (id) => {
      const response = await getRequest(id).expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    },
  );

  it('requires authentication', async () => {
    const [first] = await listItems();
    await api()
      .get(`/v1/puzzles/${first?.id ?? ''}`)
      .expect(401);
  });

  it('is open to a guest and to an account', async () => {
    const [first] = await listItems();
    const asAccount = await accountToken();
    for (const bearer of [token, asAccount]) {
      await getRequest(first?.id ?? '', bearer).expect(200);
    }
  });
});

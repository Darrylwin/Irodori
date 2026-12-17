import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

/**
 * One test per CHECK constraint, partial index and trigger of prisma/constraints.sql,
 * run against a real PostgreSQL where the real migrations were applied.
 * Each refusal is matched on the name of the constraint (or the message of the trigger),
 * and the data of every test breaks only the rule under test.
 */

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

let db: TestDatabase;
let prisma: PrismaClient;
let sequence = 0;
let nextColorSlot = 0;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = db.prisma;
});

afterAll(async () => {
  await db.stop();
});

beforeEach(async () => {
  sequence = 0;
  nextColorSlot = 0;
  // TRUNCATE does not fire row level triggers: the protections of published
  // puzzles and of the journal do not get in the way of the cleanup.
  await prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
});

// ---------------------------------------------------------------------------
//  Assertions
// ---------------------------------------------------------------------------

async function rejection(operation: PromiseLike<unknown>): Promise<unknown> {
  try {
    await operation;
  } catch (error) {
    return error;
  }
  throw new Error(
    'The database accepted an operation that it should have refused',
  );
}

function describeError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return `${error.code} ${error.message} ${JSON.stringify(error.meta ?? {})}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** The refusal must come from the expected constraint or trigger. */
async function expectDbError(
  operation: PromiseLike<unknown>,
  expected: string | RegExp,
): Promise<void> {
  const text = describeError(await rejection(operation));
  if (typeof expected === 'string') {
    expect(text).toContain(expected);
  } else {
    expect(text).toMatch(expected);
  }
}

/**
 * Partial unique indexes: Prisma reports the columns, not the name of the index.
 * Each test below makes sure that no other unique rule can be the one that fails.
 */
async function expectUniqueViolation(
  operation: PromiseLike<unknown>,
): Promise<void> {
  const error = await rejection(operation);
  expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  expect(
    error instanceof Prisma.PrismaClientKnownRequestError && error.code,
  ).toBe('P2002');
}

// ---------------------------------------------------------------------------
//  Builders (valid by default: a test overrides only what it breaks)
// ---------------------------------------------------------------------------

const nextId = () => ++sequence;
const bytes = (length: number) => new Uint8Array(randomBytes(length));
const inOneHour = () => new Date(Date.now() + 3_600_000);
const anHourAgo = () => new Date(Date.now() - 3_600_000);
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

function randomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length));
  }
  return code;
}

const guest = (overrides: Partial<Prisma.UserCreateInput> = {}) =>
  prisma.user.create({
    data: { kind: 'GUEST', displayName: 'Guest', ...overrides },
  });

const account = (overrides: Partial<Prisma.UserCreateInput> = {}) =>
  prisma.user.create({
    data: {
      kind: 'ACCOUNT',
      displayName: 'Account',
      email: `account${nextId()}@test.dev`,
      ...overrides,
    },
  });

function puzzleData(
  overrides: Partial<Prisma.PuzzleCreateInput> = {},
): Prisma.PuzzleCreateInput {
  return {
    slug: `puzzle-${nextId()}`,
    version: 1,
    title: 'Test puzzle',
    difficulty: 1,
    width: 8,
    height: 8,
    colorCount: 2,
    paintableCells: 64,
    targetGrid: '1'.repeat(64),
    contentHash: randomBytes(32).toString('hex'),
    author: 'Test',
    license: 'ORIGINAL',
    ...overrides,
  };
}

const draftPuzzle = (overrides: Partial<Prisma.PuzzleCreateInput> = {}) =>
  prisma.puzzle.create({ data: puzzleData(overrides) });

const addPalette = (puzzleId: string, numbers: number[]) =>
  prisma.puzzleColor.createMany({
    data: numbers.map((number) => ({
      puzzleId,
      number,
      hex: `#${number.toString(16).padStart(2, '0').toUpperCase()}0000`,
    })),
  });

const publish = (id: string) =>
  prisma.puzzle.update({
    where: { id },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
  });

const retire = (id: string) =>
  prisma.puzzle.update({
    where: { id },
    data: { status: 'RETIRED', retiredAt: new Date() },
  });

async function publishedPuzzle(
  overrides: Partial<Prisma.PuzzleCreateInput> = {},
) {
  const puzzle = await draftPuzzle(overrides);
  await addPalette(puzzle.id, range(puzzle.colorCount));
  return publish(puzzle.id);
}

const createRoom = (
  puzzleId: string,
  overrides: Partial<Prisma.RoomUncheckedCreateInput> = {},
) =>
  prisma.room.create({ data: { code: randomCode(), puzzleId, ...overrides } });

async function newRoom(
  overrides: Partial<Prisma.RoomUncheckedCreateInput> = {},
) {
  const puzzle = await publishedPuzzle();
  const room = await createRoom(puzzle.id, overrides);
  return { puzzle, room };
}

function participantData(
  roomId: string,
  userId: string | null,
  overrides: Partial<Prisma.RoomParticipantUncheckedCreateInput> = {},
): Prisma.RoomParticipantUncheckedCreateInput {
  return {
    roomId,
    userId,
    displayName: `Player ${nextId()}`,
    colorSlot: nextColorSlot++ % 16,
    joinMethod: 'CREATOR',
    ...overrides,
  };
}

async function addHuman(
  roomId: string,
  overrides: Partial<Prisma.RoomParticipantUncheckedCreateInput> = {},
) {
  const user = await guest();
  return prisma.roomParticipant.create({
    data: participantData(roomId, user.id, overrides),
  });
}

const addBot = (
  roomId: string,
  overrides: Partial<Prisma.RoomParticipantUncheckedCreateInput> = {},
) =>
  prisma.roomParticipant.create({
    data: participantData(roomId, null, {
      kind: 'BOT',
      joinMethod: 'BOT',
      ...overrides,
    }),
  });

const hasLeft = () => ({ status: 'LEFT' as const, leftAt: new Date() });

async function roomWithHost() {
  const { room } = await newRoom();
  const host = await addHuman(room.id, { role: 'HOST' });
  return { room, host };
}

const eventData = (
  roomId: string,
  seq: number,
  overrides: Partial<Prisma.RoomEventUncheckedCreateInput> = {},
): Prisma.RoomEventUncheckedCreateInput => ({
  roomId,
  seq,
  epoch: 0,
  type: 'ROOM_COMPLETED',
  payload: {},
  occurredAt: new Date(),
  ...overrides,
});

const snapshotData = (
  roomId: string,
  overrides: Partial<Prisma.RoomSnapshotUncheckedCreateInput> = {},
): Prisma.RoomSnapshotUncheckedCreateInput => ({
  roomId,
  seq: 0,
  epoch: 0,
  reason: 'FINAL',
  grid: '1'.repeat(64),
  correctCells: 0,
  ...overrides,
});

// ---------------------------------------------------------------------------
//  users
// ---------------------------------------------------------------------------

describe('users', () => {
  it('refuses a blank display name', async () => {
    await expectDbError(
      guest({ displayName: '   ' }),
      'users_display_name_len',
    );
  });

  it('refuses an e-mail that is not lowercase', async () => {
    await expectDbError(
      account({ email: 'Bob@Example.com' }),
      'users_email_lowercase',
    );
  });

  it('refuses a guest that has an e-mail', async () => {
    await expectDbError(
      guest({ email: 'guest@test.dev' }),
      'users_email_by_kind',
    );
  });

  it('refuses an account without e-mail', async () => {
    await expectDbError(account({ email: null }), 'users_email_by_kind');
  });

  it('accepts an anonymized account without e-mail', async () => {
    const user = await account({ email: null, anonymizedAt: new Date() });
    expect(user.email).toBeNull();
  });

  it('refuses an upgrade date on a guest', async () => {
    await expectDbError(
      guest({ upgradedAt: new Date() }),
      'users_upgraded_is_account',
    );
  });

  it('accepts an upgrade date on an account', async () => {
    const user = await account({ upgradedAt: new Date() });
    expect(user.upgradedAt).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  credentials and sessions
// ---------------------------------------------------------------------------

describe('credentials', () => {
  it('refuses a password credential without hash', async () => {
    const user = await account();
    await expectDbError(
      prisma.credential.create({
        data: {
          userId: user.id,
          provider: 'PASSWORD',
          subject: 'a@test.dev',
          secretHash: null,
        },
      }),
      'credentials_secret_by_provider',
    );
  });

  it('refuses a hash on a provider that is not PASSWORD', async () => {
    const user = await account();
    await expectDbError(
      prisma.credential.create({
        data: {
          userId: user.id,
          provider: 'GOOGLE',
          subject: 'sub-1',
          secretHash: 'x',
        },
      }),
      'credentials_secret_by_provider',
    );
  });

  it('accepts a password credential with a hash and an external one without', async () => {
    const user = await account();
    await prisma.credential.create({
      data: {
        userId: user.id,
        provider: 'PASSWORD',
        subject: 'a@test.dev',
        secretHash: 'hash',
      },
    });
    await prisma.credential.create({
      data: { userId: user.id, provider: 'GOOGLE', subject: 'sub-1' },
    });
    expect(await prisma.credential.count()).toBe(2);
  });
});

describe('sessions', () => {
  it('refuses a token hash that is not 32 bytes', async () => {
    const user = await guest();
    await expectDbError(
      prisma.session.create({
        data: { userId: user.id, tokenHash: bytes(31), expiresAt: inOneHour() },
      }),
      'sessions_token_hash_len',
    );
  });

  it('refuses a session that expires before its creation', async () => {
    const user = await guest();
    await expectDbError(
      prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: bytes(32),
          createdAt: new Date(),
          expiresAt: anHourAgo(),
        },
      }),
      'sessions_expiry_after_creation',
    );
  });

  it('accepts a valid session', async () => {
    const user = await guest();
    const session = await prisma.session.create({
      data: { userId: user.id, tokenHash: bytes(32), expiresAt: inOneHour() },
    });
    expect(session.revokedAt).toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  puzzles and puzzle_colors
// ---------------------------------------------------------------------------

describe('puzzles: CHECK constraints', () => {
  const cases: [string, string, Partial<Prisma.PuzzleCreateInput>][] = [
    ['puzzles_slug_format', 'spaces and capitals', { slug: 'Bad Slug' }],
    ['puzzles_version_positive', 'version 0', { version: 0 }],
    ['puzzles_difficulty_range', 'difficulty 6', { difficulty: 6 }],
    [
      'puzzles_dimensions_range',
      'width 7',
      { width: 7, targetGrid: '1'.repeat(56), paintableCells: 56 },
    ],
    ['puzzles_color_count_range', '36 colors', { colorCount: 36 }],
    [
      'puzzles_grid_length',
      'grid shorter than width * height',
      { targetGrid: '1'.repeat(63), paintableCells: 63 },
    ],
    [
      'puzzles_grid_alphabet',
      'a cell above the palette size',
      { targetGrid: '3' + '1'.repeat(63) },
    ],
    [
      'puzzles_paintable_cells_matches_grid',
      'wrong count',
      { paintableCells: 10 },
    ],
    [
      'puzzles_paintable_cells_matches_grid',
      'no paintable cell',
      { targetGrid: '0'.repeat(64), paintableCells: 0 },
    ],
    [
      'puzzles_content_hash_format',
      'not a sha-256',
      { contentHash: 'not-a-hash' },
    ],
    [
      'puzzles_published_at_by_status',
      'draft with a publication date',
      { publishedAt: new Date() },
    ],
    [
      'puzzles_retired_at_by_status',
      'draft with a retirement date',
      { retiredAt: new Date() },
    ],
  ];

  it.each(cases)(
    'refuses %s (%s)',
    async (constraint, _description, overrides) => {
      await expectDbError(draftPuzzle(overrides), constraint);
    },
  );

  it('accepts the valid default puzzle used by the other tests', async () => {
    const puzzle = await draftPuzzle();
    expect(puzzle.status).toBe('DRAFT');
  });
});

describe('puzzle_colors: CHECK constraints', () => {
  it('refuses a number above 35', async () => {
    const puzzle = await draftPuzzle();
    await expectDbError(
      prisma.puzzleColor.create({
        data: { puzzleId: puzzle.id, number: 36, hex: '#FF0000' },
      }),
      'puzzle_colors_number_range',
    );
  });

  it('refuses a number below 1', async () => {
    const puzzle = await draftPuzzle();
    await expectDbError(
      prisma.puzzleColor.create({
        data: { puzzleId: puzzle.id, number: 0, hex: '#FF0000' },
      }),
      'puzzle_colors_number_range',
    );
  });

  it.each(['#ff0000', 'FF0000', '#FF00'])(
    'refuses the hex value %s',
    async (hex) => {
      const puzzle = await draftPuzzle();
      await expectDbError(
        prisma.puzzleColor.create({
          data: { puzzleId: puzzle.id, number: 1, hex },
        }),
        'puzzle_colors_hex_format',
      );
    },
  );
});

describe('puzzles_guard trigger', () => {
  it('lets a draft be edited freely', async () => {
    const puzzle = await draftPuzzle();
    const edited = await prisma.puzzle.update({
      where: { id: puzzle.id },
      data: { title: 'Other title', targetGrid: '2'.repeat(64) },
    });
    expect(edited.title).toBe('Other title');
    expect(edited.targetGrid).toBe('2'.repeat(64));
  });

  it('lets a draft with its palette be deleted', async () => {
    const puzzle = await draftPuzzle();
    await addPalette(puzzle.id, [1, 2]);
    await prisma.puzzle.delete({ where: { id: puzzle.id } });
    expect(await prisma.puzzleColor.count()).toBe(0);
  });

  const incompletePalettes: [string, number, number[]][] = [
    ['no color at all', 2, []],
    ['a color missing', 3, [1, 2]],
    ['a gap in the numbering', 2, [1, 3]],
  ];

  it.each(incompletePalettes)(
    'refuses to publish a puzzle with %s',
    async (_description, colorCount, numbers) => {
      const puzzle = await draftPuzzle({ colorCount });
      await addPalette(puzzle.id, numbers);
      await expectDbError(publish(puzzle.id), 'palette incomplete');
    },
  );

  it('publishes a puzzle whose palette is complete', async () => {
    const puzzle = await publishedPuzzle({ colorCount: 3 });
    expect(puzzle.status).toBe('PUBLISHED');
  });

  const frozenFields: [string, Prisma.PuzzleUpdateInput][] = [
    ['title', { title: 'Other title' }],
    ['slug', { slug: 'other-slug' }],
    ['version', { version: 2 }],
    ['width', { width: 9 }],
    ['height', { height: 9 }],
    ['colorCount', { colorCount: 3 }],
    ['paintableCells', { paintableCells: 10 }],
    ['targetGrid', { targetGrid: '2'.repeat(64) }],
    ['contentHash', { contentHash: randomBytes(32).toString('hex') }],
  ];

  it.each(frozenFields)('freezes %s once published', async (_field, data) => {
    const puzzle = await publishedPuzzle();
    await expectDbError(
      prisma.puzzle.update({ where: { id: puzzle.id }, data }),
      'its content is immutable',
    );
  });

  it('keeps a retired puzzle frozen too', async () => {
    const puzzle = await publishedPuzzle();
    await retire(puzzle.id);
    await expectDbError(
      prisma.puzzle.update({
        where: { id: puzzle.id },
        data: { title: 'Other title' },
      }),
      'its content is immutable',
    );
  });

  it('still allows to change the metadata of a published puzzle', async () => {
    const puzzle = await publishedPuzzle();
    const edited = await prisma.puzzle.update({
      where: { id: puzzle.id },
      data: {
        description: 'A new description',
        difficulty: 3,
        tags: ['animal'],
      },
    });
    expect(edited.difficulty).toBe(3);
  });

  it('allows PUBLISHED to RETIRED', async () => {
    const puzzle = await publishedPuzzle();
    expect((await retire(puzzle.id)).status).toBe('RETIRED');
  });

  it('refuses to turn a published puzzle back into a draft', async () => {
    const puzzle = await publishedPuzzle();
    await expectDbError(
      prisma.puzzle.update({
        where: { id: puzzle.id },
        data: { status: 'DRAFT', publishedAt: null },
      }),
      'invalid status transition',
    );
  });

  it('refuses to publish a retired puzzle again', async () => {
    const puzzle = await publishedPuzzle();
    await retire(puzzle.id);
    await expectDbError(
      prisma.puzzle.update({
        where: { id: puzzle.id },
        data: { status: 'PUBLISHED', retiredAt: null },
      }),
      'invalid status transition',
    );
  });

  it('refuses to retire a draft', async () => {
    const puzzle = await draftPuzzle();
    await expectDbError(retire(puzzle.id), 'invalid status transition');
  });

  it('refuses to delete a published puzzle', async () => {
    const puzzle = await publishedPuzzle();
    await expectDbError(
      prisma.puzzle.delete({ where: { id: puzzle.id } }),
      'it cannot be deleted',
    );
  });

  it('refuses to delete a retired puzzle', async () => {
    const puzzle = await publishedPuzzle();
    await retire(puzzle.id);
    await expectDbError(
      prisma.puzzle.delete({ where: { id: puzzle.id } }),
      'it cannot be deleted',
    );
  });
});

describe('puzzle_colors_guard trigger', () => {
  it('refuses to add a color to a published puzzle', async () => {
    const puzzle = await publishedPuzzle();
    await expectDbError(addPalette(puzzle.id, [3]), 'its palette is immutable');
  });

  it('refuses to edit a color of a published puzzle', async () => {
    const puzzle = await publishedPuzzle();
    await expectDbError(
      prisma.puzzleColor.update({
        where: { puzzleId_number: { puzzleId: puzzle.id, number: 1 } },
        data: { label: 'Other' },
      }),
      'its palette is immutable',
    );
  });

  it('refuses to delete a color of a published puzzle', async () => {
    const puzzle = await publishedPuzzle();
    await expectDbError(
      prisma.puzzleColor.delete({
        where: { puzzleId_number: { puzzleId: puzzle.id, number: 1 } },
      }),
      'its palette is immutable',
    );
  });

  it('lets the palette of a draft change', async () => {
    const puzzle = await draftPuzzle();
    await addPalette(puzzle.id, [1, 2]);
    await prisma.puzzleColor.update({
      where: { puzzleId_number: { puzzleId: puzzle.id, number: 1 } },
      data: { label: 'Red' },
    });
    await prisma.puzzleColor.delete({
      where: { puzzleId_number: { puzzleId: puzzle.id, number: 2 } },
    });
    expect(await prisma.puzzleColor.count()).toBe(1);
  });
});

// ---------------------------------------------------------------------------
//  rooms
// ---------------------------------------------------------------------------

describe('rooms: CHECK constraints', () => {
  const cases: [string, string, Partial<Prisma.RoomUncheckedCreateInput>][] = [
    ['rooms_code_format', 'lowercase', { code: 'abc123' }],
    [
      'rooms_code_format',
      'letters excluded from the alphabet',
      { code: 'ILO123' },
    ],
    ['rooms_code_format', 'five characters', { code: '12345' }],
    ['rooms_max_players_range', 'zero players', { maxPlayers: 0 }],
    ['rooms_max_players_range', 'seventeen players', { maxPlayers: 17 }],
    ['rooms_counters_non_negative', 'negative epoch', { epoch: -1 }],
    [
      'rooms_counters_non_negative',
      'negative persisted seq',
      { persistedSeq: -1 },
    ],
    [
      'rooms_counters_non_negative',
      'negative correct cells',
      { correctCells: -1 },
    ],
    [
      'rooms_closed_at_by_status',
      'active with a closing date',
      { closedAt: new Date() },
    ],
    [
      'rooms_closed_at_by_status',
      'completed without closing date',
      { status: 'COMPLETED' },
    ],
    [
      'rooms_purge_only_when_closed',
      'journal purged while active',
      { journalPurgedAt: new Date() },
    ],
  ];

  it.each(cases)(
    'refuses %s (%s)',
    async (constraint, _description, overrides) => {
      const puzzle = await publishedPuzzle();
      await expectDbError(createRoom(puzzle.id, overrides), constraint);
    },
  );

  it('accepts a closed room with a closing date and a purged journal', async () => {
    const puzzle = await publishedPuzzle();
    const room = await createRoom(puzzle.id, {
      status: 'ENDED',
      closedAt: new Date(),
      journalPurgedAt: new Date(),
    });
    expect(room.status).toBe('ENDED');
  });
});

describe('rooms_guard trigger', () => {
  it('freezes the code of a room', async () => {
    const { room } = await newRoom();
    await expectDbError(
      prisma.room.update({
        where: { id: room.id },
        data: { code: randomCode() },
      }),
      'immutable',
    );
  });

  it('freezes the puzzle of a room', async () => {
    const { room } = await newRoom();
    const other = await publishedPuzzle();
    await expectDbError(
      prisma.room.update({
        where: { id: room.id },
        data: { puzzleId: other.id },
      }),
      'immutable',
    );
  });

  it('closes an active room', async () => {
    const { room } = await newRoom();
    const closed = await prisma.room.update({
      where: { id: room.id },
      data: { status: 'COMPLETED', closedAt: new Date() },
    });
    expect(closed.status).toBe('COMPLETED');
  });

  it('refuses to reopen a closed room', async () => {
    const { room } = await newRoom({
      status: 'COMPLETED',
      closedAt: new Date(),
    });
    await expectDbError(
      prisma.room.update({
        where: { id: room.id },
        data: { status: 'ACTIVE', closedAt: null },
      }),
      'a closed room cannot change status',
    );
  });

  it('refuses to change the final status of a closed room', async () => {
    const { room } = await newRoom({
      status: 'COMPLETED',
      closedAt: new Date(),
    });
    await expectDbError(
      prisma.room.update({ where: { id: room.id }, data: { status: 'ENDED' } }),
      'a closed room cannot change status',
    );
  });

  it('still lets a closed room record the purge of its journal', async () => {
    const { room } = await newRoom({ status: 'ENDED', closedAt: new Date() });
    const purged = await prisma.room.update({
      where: { id: room.id },
      data: { journalPurgedAt: new Date() },
    });
    expect(purged.journalPurgedAt).not.toBeNull();
  });

  it('refuses a persisted seq that goes backwards', async () => {
    const { room } = await newRoom({ persistedSeq: 10 });
    await expectDbError(
      prisma.room.update({ where: { id: room.id }, data: { persistedSeq: 5 } }),
      'persisted_seq cannot decrease',
    );
  });

  it('accepts a persisted seq that stays or goes forward', async () => {
    const { room } = await newRoom({ persistedSeq: 10 });
    await prisma.room.update({
      where: { id: room.id },
      data: { persistedSeq: 10 },
    });
    const moved = await prisma.room.update({
      where: { id: room.id },
      data: { persistedSeq: 11 },
    });
    expect(moved.persistedSeq).toBe(11);
  });
});

// ---------------------------------------------------------------------------
//  room_participants
// ---------------------------------------------------------------------------

describe('room_participants: CHECK constraints', () => {
  interface Context {
    userId: string;
    id: string;
  }

  const cases: [
    string,
    string,
    (context: Context) => Partial<Prisma.RoomParticipantUncheckedCreateInput>,
  ][] = [
    [
      'room_participants_display_name_len',
      'blank name',
      () => ({ displayName: '   ' }),
    ],
    [
      'room_participants_color_slot_range',
      'slot 16',
      () => ({ colorSlot: 16 }),
    ],
    [
      'room_participants_color_slot_range',
      'slot -1',
      () => ({ colorSlot: -1 }),
    ],
    [
      'room_participants_bot_has_no_user',
      'a human without user',
      () => ({ userId: null }),
    ],
    [
      'room_participants_bot_has_no_user',
      'a bot with a user',
      () => ({ kind: 'BOT', joinMethod: 'BOT' }),
    ],
    [
      'room_participants_bot_is_player',
      'a bot host',
      () => ({ kind: 'BOT', userId: null, joinMethod: 'BOT', role: 'HOST' }),
    ],
    [
      'room_participants_join_method_bot',
      'a human who joined as a bot',
      () => ({ joinMethod: 'BOT' }),
    ],
    [
      'room_participants_join_method_bot',
      'a bot who did not join as a bot',
      () => ({ kind: 'BOT', userId: null }),
    ],
    [
      'room_participants_left_at_by_status',
      'an active participant with a leaving date',
      () => ({ leftAt: new Date() }),
    ],
    [
      'room_participants_left_at_by_status',
      'a left participant without leaving date',
      () => ({ status: 'LEFT' }),
    ],
    [
      'room_participants_host_is_active',
      'a host who left',
      () => ({ role: 'HOST', ...hasLeft() }),
    ],
    [
      'room_participants_removed_by_by_status',
      'removed without remover',
      () => ({ status: 'REMOVED', leftAt: new Date() }),
    ],
    [
      'room_participants_removed_by_by_status',
      'a remover on an active participant',
      () => ({ removedById: randomUUID() }),
    ],
    [
      'room_participants_removed_by_by_status',
      'a participant removed by himself',
      ({ id }) => ({
        id,
        status: 'REMOVED',
        leftAt: new Date(),
        removedById: id,
      }),
    ],
  ];

  it.each(cases)('refuses %s (%s)', async (constraint, _description, build) => {
    const { room } = await newRoom();
    const user = await guest();
    const id = randomUUID();
    await expectDbError(
      prisma.roomParticipant.create({
        data: participantData(room.id, user.id, build({ userId: user.id, id })),
      }),
      constraint,
    );
  });

  it('accepts a removed participant that names the host who removed him', async () => {
    const { room, host } = await roomWithHost();
    const removed = await addHuman(room.id, {
      status: 'REMOVED',
      leftAt: new Date(),
      removedById: host.id,
    });
    expect(removed.removedById).toBe(host.id);
  });

  it('accepts a bot', async () => {
    const { room } = await newRoom();
    const bot = await addBot(room.id);
    expect(bot.userId).toBeNull();
  });
});

describe('room_participants: one user, one row per room', () => {
  it('refuses the same user twice in a room', async () => {
    const { room } = await newRoom();
    const user = await guest();
    await prisma.roomParticipant.create({
      data: participantData(room.id, user.id),
    });
    await expectDbError(
      prisma.roomParticipant.create({
        data: participantData(room.id, user.id),
      }),
      /room_id.*user_id|user_id.*room_id/,
    );
  });
});

describe('room_participants_one_active_host index', () => {
  it('refuses a second active host', async () => {
    const { room } = await newRoom();
    await addHuman(room.id, { role: 'HOST' });
    await expectUniqueViolation(addHuman(room.id, { role: 'HOST' }));
  });

  it('accepts a new host once the previous one has left', async () => {
    const { room } = await newRoom();
    await addHuman(room.id, { role: 'PLAYER', ...hasLeft() });
    const host = await addHuman(room.id, { role: 'HOST' });
    expect(host.role).toBe('HOST');
  });

  it('transfers the role when the old host is demoted before the new one is promoted', async () => {
    const { room } = await newRoom();
    const oldHost = await addHuman(room.id, { role: 'HOST' });
    const newHost = await addHuman(room.id);

    await prisma.$transaction([
      prisma.roomParticipant.update({
        where: { id: oldHost.id },
        data: { role: 'PLAYER' },
      }),
      prisma.roomParticipant.update({
        where: { id: newHost.id },
        data: { role: 'HOST' },
      }),
    ]);

    const hosts = await prisma.roomParticipant.findMany({
      where: { roomId: room.id, role: 'HOST' },
    });
    expect(hosts.map((host) => host.id)).toEqual([newHost.id]);
  });

  it('refuses the transfer when the new host is promoted first, and rolls everything back', async () => {
    const { room } = await newRoom();
    const oldHost = await addHuman(room.id, { role: 'HOST' });
    const newHost = await addHuman(room.id);

    await expectUniqueViolation(
      prisma.$transaction([
        prisma.roomParticipant.update({
          where: { id: newHost.id },
          data: { role: 'HOST' },
        }),
        prisma.roomParticipant.update({
          where: { id: oldHost.id },
          data: { role: 'PLAYER' },
        }),
      ]),
    );

    const hosts = await prisma.roomParticipant.findMany({
      where: { roomId: room.id, role: 'HOST' },
    });
    expect(hosts.map((host) => host.id)).toEqual([oldHost.id]);
  });

  it('lets a host leave in a single statement that also demotes him', async () => {
    const { room } = await newRoom();
    const host = await addHuman(room.id, { role: 'HOST' });
    const left = await prisma.roomParticipant.update({
      where: { id: host.id },
      data: { role: 'PLAYER', ...hasLeft() },
    });
    expect(left.status).toBe('LEFT');
  });
});

describe('room_participants_active_color_slot index', () => {
  it('refuses two active participants with the same color', async () => {
    const { room } = await newRoom();
    await addHuman(room.id, { colorSlot: 3 });
    await expectUniqueViolation(addHuman(room.id, { colorSlot: 3 }));
  });

  it('accepts the same color for a participant who left', async () => {
    const { room } = await newRoom();
    await addHuman(room.id, { colorSlot: 3, ...hasLeft() });
    const active = await addHuman(room.id, { colorSlot: 3 });
    expect(active.colorSlot).toBe(3);
  });

  it('accepts the same color in two different rooms', async () => {
    const { room } = await newRoom();
    const { room: other } = await newRoom();
    await addHuman(room.id, { colorSlot: 3 });
    const second = await addHuman(other.id, { colorSlot: 3 });
    expect(second.colorSlot).toBe(3);
  });

  it('refuses to bring back a player whose color was taken meanwhile', async () => {
    // A returning player keeps his row: the application must give him a free
    // slot again if his old one is taken, otherwise the return fails here.
    const { room } = await newRoom();
    const returning = await addHuman(room.id, { colorSlot: 3, ...hasLeft() });
    await addHuman(room.id, { colorSlot: 3 });
    await expectUniqueViolation(
      prisma.roomParticipant.update({
        where: { id: returning.id },
        data: { status: 'ACTIVE', leftAt: null },
      }),
    );
  });
});

describe('room_participants_one_bot index', () => {
  it('refuses a second bot in the same room', async () => {
    const { room } = await newRoom();
    await addBot(room.id);
    await expectUniqueViolation(addBot(room.id));
  });

  it('refuses a second bot even when the first one left', async () => {
    const { room } = await newRoom();
    await addBot(room.id, hasLeft());
    await expectUniqueViolation(addBot(room.id));
  });

  it('accepts one bot per room', async () => {
    const { room } = await newRoom();
    const { room: other } = await newRoom();
    await addBot(room.id);
    const bot = await addBot(other.id);
    expect(bot.kind).toBe('BOT');
  });
});

// ---------------------------------------------------------------------------
//  room_invites
// ---------------------------------------------------------------------------

describe('room_invites: CHECK constraints', () => {
  const cases: [
    string,
    string,
    Partial<Prisma.RoomInviteUncheckedCreateInput>,
  ][] = [
    ['room_invites_token_hash_len', '31 bytes', { tokenHash: bytes(31) }],
    [
      'room_invites_expiry_after_creation',
      'expired before creation',
      { createdAt: new Date(), expiresAt: anHourAgo() },
    ],
    ['room_invites_uses_valid', 'negative use count', { useCount: -1 }],
    ['room_invites_uses_valid', 'zero max uses', { maxUses: 0 }],
    [
      'room_invites_uses_valid',
      'more uses than allowed',
      { maxUses: 2, useCount: 3 },
    ],
  ];

  it.each(cases)(
    'refuses %s (%s)',
    async (constraint, _description, overrides) => {
      const { room, host } = await roomWithHost();
      await expectDbError(
        prisma.roomInvite.create({
          data: {
            roomId: room.id,
            createdById: host.id,
            tokenHash: bytes(32),
            expiresAt: inOneHour(),
            ...overrides,
          },
        }),
        constraint,
      );
    },
  );

  it('accepts an invite that has used all its uses', async () => {
    const { room, host } = await roomWithHost();
    const invite = await prisma.roomInvite.create({
      data: {
        roomId: room.id,
        createdById: host.id,
        tokenHash: bytes(32),
        expiresAt: inOneHour(),
        maxUses: 2,
        useCount: 2,
      },
    });
    expect(invite.useCount).toBe(2);
  });
});

// ---------------------------------------------------------------------------
//  room_events
// ---------------------------------------------------------------------------

describe('room_events: CHECK constraints', () => {
  const cases: [
    string,
    string,
    Partial<Prisma.RoomEventUncheckedCreateInput>,
  ][] = [
    ['room_events_seq_positive', 'seq 0', { seq: 0 }],
    ['room_events_epoch_non_negative', 'epoch -1', { epoch: -1 }],
    ['room_events_payload_is_object', 'an array payload', { payload: [] }],
  ];

  it.each(cases)(
    'refuses %s (%s)',
    async (constraint, _description, overrides) => {
      const { room } = await newRoom();
      await expectDbError(
        prisma.roomEvent.create({ data: eventData(room.id, 1, overrides) }),
        constraint,
      );
    },
  );

  it.each(['CELLS_PAINTED', 'ACTION_UNDONE'] as const)(
    'refuses a %s event without author',
    async (type) => {
      const { room } = await roomWithHost();
      await expectDbError(
        prisma.roomEvent.create({
          data: eventData(room.id, 1, {
            type,
            actionId: randomUUID(),
            participantId: null,
          }),
        }),
        'room_events_drawing_has_author_and_action',
      );
    },
  );

  it.each(['CELLS_PAINTED', 'ACTION_UNDONE'] as const)(
    'refuses a %s event without gesture',
    async (type) => {
      const { room, host } = await roomWithHost();
      await expectDbError(
        prisma.roomEvent.create({
          data: eventData(room.id, 1, {
            type,
            participantId: host.id,
            actionId: null,
          }),
        }),
        'room_events_drawing_has_author_and_action',
      );
    },
  );

  it('accepts a drawing event with author and gesture', async () => {
    const { room, host } = await roomWithHost();
    const event = await prisma.roomEvent.create({
      data: eventData(room.id, 1, {
        type: 'CELLS_PAINTED',
        participantId: host.id,
        actionId: randomUUID(),
        payload: { cells: [[0, 1]], prev: [0] },
      }),
    });
    expect(event.seq).toBe(1);
  });

  it('accepts a system event without author and gesture', async () => {
    const { room } = await newRoom();
    const event = await prisma.roomEvent.create({
      data: eventData(room.id, 1),
    });
    expect(event.participantId).toBeNull();
  });
});

describe('room_events: identity and redelivery', () => {
  it('refuses two events with the same room and seq', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });
    await expectUniqueViolation(
      prisma.roomEvent.create({ data: eventData(room.id, 1) }),
    );
  });

  it('makes the flush idempotent: delivering a batch twice stores it once', async () => {
    const { room } = await newRoom();
    const batch = [eventData(room.id, 1), eventData(room.id, 2)];

    const first = await prisma.roomEvent.createMany({
      data: batch,
      skipDuplicates: true,
    });
    const again = await prisma.roomEvent.createMany({
      data: batch,
      skipDuplicates: true,
    });

    expect(first.count).toBe(2);
    expect(again.count).toBe(0);
    expect(await prisma.roomEvent.count({ where: { roomId: room.id } })).toBe(
      2,
    );
  });
});

describe('room_events_append_only trigger', () => {
  it('refuses to update an event', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });
    await expectDbError(
      prisma.roomEvent.update({
        where: { roomId_seq: { roomId: room.id, seq: 1 } },
        data: { payload: { changed: true } },
      }),
      'UPDATE is forbidden',
    );
  });

  it('refuses to delete an event by default', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });
    await expectDbError(
      prisma.roomEvent.delete({
        where: { roomId_seq: { roomId: room.id, seq: 1 } },
      }),
      'DELETE requires',
    );
    expect(await prisma.roomEvent.count()).toBe(1);
  });

  it('refuses to delete a room that still has a journal', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });
    await expectDbError(
      prisma.room.delete({ where: { id: room.id } }),
      'DELETE requires',
    );
    expect(await prisma.room.count()).toBe(1);
  });

  it('allows the purge inside a transaction that declares it', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.createMany({
      data: [eventData(room.id, 1), eventData(room.id, 2)],
    });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL app.allow_event_purge = 'on'`;
      await tx.roomEvent.deleteMany({ where: { roomId: room.id } });
    });

    expect(await prisma.roomEvent.count()).toBe(0);
  });

  it('allows the cascade of a room deletion inside a declared purge', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL app.allow_event_purge = 'on'`;
      await tx.room.delete({ where: { id: room.id } });
    });

    expect(await prisma.room.count()).toBe(0);
    expect(await prisma.roomEvent.count()).toBe(0);
  });

  it('ends the permission with the transaction', async () => {
    const { room } = await newRoom();
    await prisma.roomEvent.create({ data: eventData(room.id, 1) });
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL app.allow_event_purge = 'on'`;
      await tx.roomEvent.deleteMany({ where: { roomId: room.id } });
    });

    await prisma.roomEvent.create({ data: eventData(room.id, 2) });
    await expectDbError(
      prisma.roomEvent.deleteMany({ where: { roomId: room.id } }),
      'DELETE requires',
    );
  });
});

// ---------------------------------------------------------------------------
//  room_snapshots
// ---------------------------------------------------------------------------

describe('room_snapshots: CHECK constraints', () => {
  const cases: [
    string,
    string,
    Partial<Prisma.RoomSnapshotUncheckedCreateInput>,
  ][] = [
    ['room_snapshots_seq_non_negative', 'seq -1', { seq: -1 }],
    ['room_snapshots_epoch_non_negative', 'epoch -1', { epoch: -1 }],
    [
      'room_snapshots_counters_non_negative',
      'correct cells -1',
      { correctCells: -1 },
    ],
    ['room_snapshots_grid_alphabet', 'uppercase grid', { grid: 'ABC' }],
    ['room_snapshots_grid_alphabet', 'empty grid', { grid: '' }],
  ];

  it.each(cases)(
    'refuses %s (%s)',
    async (constraint, _description, overrides) => {
      const { room } = await newRoom();
      await expectDbError(
        prisma.roomSnapshot.create({ data: snapshotData(room.id, overrides) }),
        constraint,
      );
    },
  );
});

describe('room_snapshots_one_final index', () => {
  it('refuses a second FINAL snapshot for a room', async () => {
    const { room } = await newRoom();
    await prisma.roomSnapshot.create({ data: snapshotData(room.id) });
    await expectUniqueViolation(
      prisma.roomSnapshot.create({ data: snapshotData(room.id, { seq: 5 }) }),
    );
  });

  it('accepts any number of checkpoints next to the FINAL snapshot', async () => {
    const { room } = await newRoom();
    await prisma.roomSnapshot.create({ data: snapshotData(room.id) });
    await prisma.roomSnapshot.create({
      data: snapshotData(room.id, { reason: 'CHECKPOINT' }),
    });
    await prisma.roomSnapshot.create({
      data: snapshotData(room.id, { reason: 'CHECKPOINT', seq: 9 }),
    });
    expect(
      await prisma.roomSnapshot.count({ where: { roomId: room.id } }),
    ).toBe(3);
  });

  it('accepts one FINAL snapshot per room', async () => {
    const { room } = await newRoom();
    const { room: other } = await newRoom();
    await prisma.roomSnapshot.create({ data: snapshotData(room.id) });
    await prisma.roomSnapshot.create({ data: snapshotData(other.id) });
    expect(await prisma.roomSnapshot.count()).toBe(2);
  });
});

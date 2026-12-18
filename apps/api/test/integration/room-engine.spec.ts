import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../../src/common/errors.js';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { EventBus } from '../../src/modules/engine/event-bus.js';
import {
  type ActivateArgs,
  RoomEngine,
} from '../../src/modules/engine/room-engine.js';
import { parseStreamEntry } from '../../src/modules/engine/stream-entry.js';
import { type EventDto, toEventDto } from '../../src/protocol/events.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let bus: EventBus;
const unsubscribers: (() => void)[] = [];

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
  bus = testApp.app.get(EventBus);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.redis.flushdb();
});

afterEach(() => {
  for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
});

// ---------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------

const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

function pick<T>(values: readonly T[], index: number): T {
  const value = values[index % values.length];
  if (value === undefined) throw new Error('Nothing to pick');
  return value;
}

/** An 8x8 room: cell 0 is not paintable, every other cell expects color 1. */
function roomArgs(overrides: Partial<ActivateArgs> = {}): ActivateArgs {
  return {
    roomId: randomUUID(),
    puzzleId: randomUUID(),
    width: 8,
    height: 8,
    colorCount: 3,
    paintableCells: 63,
    targetGrid: '0' + '1'.repeat(63),
    ...overrides,
  };
}

async function newRoom(overrides: Partial<ActivateArgs> = {}): Promise<string> {
  const args = roomArgs(overrides);
  await engine.activate(args);
  return args.roomId;
}

function record(roomId: string): EventDto[] {
  const events: EventDto[] = [];
  unsubscribers.push(
    bus.subscribe((message) => {
      if (message.roomId === roomId) events.push(message.event);
    }),
  );
  return events;
}

async function readStream(roomId: string) {
  const entries = await testApp.redis.xrange(roomKeys(roomId).events, '-', '+');
  return entries.map(parseStreamEntry);
}

async function expectRejection(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ code });
}

const paintCommand = (cells: [number, number][], actionId = 'g1') => ({
  opId: randomUUID(),
  actionId,
  cells,
});

// ---------------------------------------------------------------------------
//  Activation and snapshot
// ---------------------------------------------------------------------------

describe('activate', () => {
  it('puts the room in Redis, in the active set, with its consumer group', async () => {
    const roomId = await newRoom();
    const keys = roomKeys(roomId);

    expect(await engine.exists(roomId)).toBe(true);
    expect(await testApp.redis.sismember('rooms:active', roomId)).toBe(1);
    expect(await testApp.redis.get(keys.target)).toBe('0' + '1'.repeat(63));

    const groups = await testApp.redis.call('XINFO', 'GROUPS', keys.events);
    expect(Array.isArray(groups)).toBe(true);
    expect(JSON.stringify(groups)).toContain('"persist"');

    expect(await engine.snapshot(roomId)).toMatchObject({
      status: 'ACTIVE',
      seq: 0,
      epoch: 0,
      correctCells: 0,
      width: 8,
      height: 8,
      colorCount: 3,
      paintableCells: 63,
      grid: '0'.repeat(64),
    });
  });

  it('is idempotent: a second call never erases a room that was painted', async () => {
    const args = roomArgs();
    await engine.activate(args);
    await engine.paint(args.roomId, 'p1', paintCommand([[5, 1]]));

    await engine.activate(args);

    const snapshot = await engine.snapshot(args.roomId);
    expect(snapshot.seq).toBe(1);
    expect(snapshot.grid.charAt(5)).toBe('1');
    expect(snapshot.correctCells).toBe(1);
  });

  it('refuses a target grid of the wrong length', async () => {
    await expect(
      engine.activate(roomArgs({ targetGrid: '1' })),
    ).rejects.toThrow(/target grid/);
  });

  it('reports a room that is not in Redis', async () => {
    expect(await engine.exists(randomUUID())).toBe(false);
    await expectRejection(engine.snapshot(randomUUID()), 'NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
//  Paint
// ---------------------------------------------------------------------------

describe('paint', () => {
  it('publishes the public event, without prev, while the journal keeps prev', async () => {
    const roomId = await newRoom();
    const published = record(roomId);

    const result = await engine.paint(
      roomId,
      'p1',
      paintCommand([[5, 2]], 'gesture-1'),
    );

    expect(result).toMatchObject({ kind: 'applied', seq: 1, epoch: 0 });
    expect(published).toEqual([
      {
        v: 1,
        type: 'cells.painted',
        seq: 1,
        epoch: 0,
        participantId: 'p1',
        actionId: 'gesture-1',
        occurredAt: expect.any(Number),
        payload: { cells: [[5, 2]] },
      },
    ]);

    const [stored] = await readStream(roomId);
    expect(stored?.payload).toEqual({ cells: [[5, 2]], prev: [0] });
    expect(stored === undefined ? undefined : toEventDto(stored)).toEqual(
      published[0],
    );
  });

  it('answers a repeated command with the first seq and publishes nothing more', async () => {
    const roomId = await newRoom();
    const published = record(roomId);
    const command = paintCommand([[5, 2]]);

    expect(await engine.paint(roomId, 'p1', command)).toMatchObject({
      kind: 'applied',
      seq: 1,
    });
    expect(await engine.paint(roomId, 'p1', command)).toEqual({
      kind: 'duplicate',
      seq: 1,
    });

    expect(published).toHaveLength(1);
    expect(await readStream(roomId)).toHaveLength(1);
  });

  it('executes a command sent ten times at once exactly once', async () => {
    const roomId = await newRoom();
    const published = record(roomId);
    const command = paintCommand([[5, 2]]);

    const results = await Promise.all(
      range(10).map(() => engine.paint(roomId, 'p1', command)),
    );

    expect(results.filter((r) => r.kind === 'applied')).toHaveLength(1);
    expect(results.filter((r) => r.kind === 'duplicate')).toHaveLength(9);
    for (const result of results) {
      expect(result).toMatchObject({ seq: 1 });
    }
    expect(published).toHaveLength(1);
    expect(await readStream(roomId)).toHaveLength(1);
  });

  it('answers noop and publishes nothing when no cell changes', async () => {
    const roomId = await newRoom();
    const published = record(roomId);
    expect(await engine.paint(roomId, 'p1', paintCommand([[5, 0]]))).toEqual({
      kind: 'noop',
    });
    expect(published).toHaveLength(0);
    expect(await readStream(roomId)).toHaveLength(0);
  });

  it('turns script rejections into AppErrors and publishes nothing', async () => {
    const roomId = await newRoom();
    const published = record(roomId);

    await expectRejection(
      engine.paint(roomId, 'p1', paintCommand([[999, 1]])),
      'VALIDATION_FAILED',
    );
    await expectRejection(
      engine.paint(roomId, 'p1', paintCommand([[4, 9]])),
      'VALIDATION_FAILED',
    );
    await expectRejection(
      engine.paint(roomId, 'p1', paintCommand([[0, 1]])),
      'CELL_NOT_PAINTABLE',
    );
    expect(published).toHaveLength(0);
    expect((await engine.snapshot(roomId)).seq).toBe(0);
  });

  it('refuses an empty batch and a batch above the limit', async () => {
    const roomId = await newRoom({
      width: 16,
      height: 16,
      paintableCells: 255,
      targetGrid: '0' + '1'.repeat(255),
    });
    await expectRejection(
      engine.paint(roomId, 'p1', paintCommand([])),
      'VALIDATION_FAILED',
    );
    const tooMany = range(65).map((i): [number, number] => [i, 1]);
    await expectRejection(
      engine.paint(roomId, 'p1', paintCommand(tooMany)),
      'VALIDATION_FAILED',
    );
    const maximum = range(64).map((i): [number, number] => [i, 1]);
    expect(
      await engine.paint(roomId, 'p1', paintCommand(maximum)),
    ).toMatchObject({ kind: 'applied' });
  });

  it('keeps the number of correct cells exact', async () => {
    const roomId = await newRoom();
    expect(
      await engine.paint(
        roomId,
        'p1',
        paintCommand([
          [1, 1],
          [2, 1],
        ]),
      ),
    ).toMatchObject({ correct: 2 });
    expect(
      await engine.paint(roomId, 'p1', paintCommand([[1, 2]], 'g2')),
    ).toMatchObject({ correct: 1 });
    expect(
      await engine.undo(roomId, 'p1', { opId: randomUUID() }),
    ).toMatchObject({ correct: 2 });
    expect((await engine.snapshot(roomId)).correctCells).toBe(2);
  });

  it('does not let a failing subscriber disturb the engine', async () => {
    const roomId = await newRoom();
    unsubscribers.push(
      bus.subscribe(() => {
        throw new Error('boom');
      }),
    );
    const published = record(roomId);

    expect(
      await engine.paint(roomId, 'p1', paintCommand([[5, 1]])),
    ).toMatchObject({ kind: 'applied', seq: 1 });
    expect(published).toHaveLength(1);
  });

  it('recovers when Redis lost its script cache', async () => {
    const roomId = await newRoom();
    await testApp.redis.call('SCRIPT', 'FLUSH');

    expect(
      await engine.paint(roomId, 'p1', paintCommand([[5, 1]])),
    ).toMatchObject({ kind: 'applied', seq: 1 });
    expect(
      await engine.undo(roomId, 'p1', { opId: randomUUID() }),
    ).toMatchObject({ kind: 'applied' });
    expect(
      await engine.append(roomId, 'MEMBER_JOINED', 'p2', { displayName: 'B' }),
    ).toMatchObject({ seq: 3 });
  });
});

// ---------------------------------------------------------------------------
//  Undo
// ---------------------------------------------------------------------------

describe('undo', () => {
  it('publishes the cells that were restored, without prev', async () => {
    const roomId = await newRoom();
    await engine.paint(roomId, 'p1', paintCommand([[5, 2]], 'gesture-1'));
    const published = record(roomId);

    const result = await engine.undo(roomId, 'p1', { opId: randomUUID() });

    expect(result).toMatchObject({ kind: 'applied', seq: 2, restored: 1 });
    expect(published).toEqual([
      {
        v: 1,
        type: 'action.undone',
        seq: 2,
        epoch: 0,
        participantId: 'p1',
        actionId: 'gesture-1',
        occurredAt: expect.any(Number),
        payload: { cells: [[5, 0]] },
      },
    ]);
    expect((await engine.snapshot(roomId)).grid.charAt(5)).toBe('0');
  });

  it('publishes an undo that restored nothing, with explicit empty cells', async () => {
    const roomId = await newRoom();
    await engine.paint(roomId, 'p1', paintCommand([[5, 2]], 'gesture-1'));
    await engine.paint(roomId, 'p2', paintCommand([[5, 3]], 'gesture-2'));
    const published = record(roomId);

    const result = await engine.undo(roomId, 'p1', { opId: randomUUID() });

    expect(result).toMatchObject({ kind: 'applied', restored: 0 });
    expect(published[0]?.payload).toEqual({ cells: [] });
    expect((await engine.snapshot(roomId)).grid.charAt(5)).toBe('3');
  });

  it('answers a repeated undo with the first result and publishes nothing more', async () => {
    const roomId = await newRoom();
    await engine.paint(roomId, 'p1', paintCommand([[5, 2]], 'g1'));
    await engine.paint(roomId, 'p1', paintCommand([[6, 2]], 'g2'));
    const published = record(roomId);
    const command = { opId: randomUUID() };

    expect(await engine.undo(roomId, 'p1', command)).toMatchObject({
      kind: 'applied',
      seq: 3,
    });
    expect(await engine.undo(roomId, 'p1', command)).toEqual({
      kind: 'duplicate',
      seq: 3,
      restored: 1,
    });
    expect(published).toHaveLength(1);
    expect((await engine.snapshot(roomId)).grid.charAt(5)).toBe('2');
  });

  it('answers NOTHING_TO_UNDO when the player has nothing to undo', async () => {
    const roomId = await newRoom();
    await expectRejection(
      engine.undo(roomId, 'p1', { opId: randomUUID() }),
      'NOTHING_TO_UNDO',
    );
  });
});

// ---------------------------------------------------------------------------
//  Closing
// ---------------------------------------------------------------------------

describe('closing a room', () => {
  it('refuses every command once the closing event was appended', async () => {
    const roomId = await newRoom();
    await engine.paint(roomId, 'p1', paintCommand([[5, 1]]));
    const published = record(roomId);

    const ended = await engine.append(
      roomId,
      'ROOM_ENDED',
      'p1',
      {},
      {
        newStatus: 'ENDED',
      },
    );
    expect(ended.event).toMatchObject({
      type: 'room.ended',
      seq: 2,
      payload: { correctCells: 1, paintableCells: 63 },
    });
    expect(published).toEqual([ended.event]);
    expect((await engine.snapshot(roomId)).status).toBe('ENDED');

    await expectRejection(
      engine.paint(roomId, 'p2', paintCommand([[6, 1]])),
      'ROOM_CLOSED',
    );
    await expectRejection(
      engine.undo(roomId, 'p1', { opId: randomUUID() }),
      'ROOM_CLOSED',
    );
    await expectRejection(
      engine.append(roomId, 'MEMBER_LEFT', 'p1', { reason: 'LEFT' }),
      'ROOM_CLOSED',
    );
    expect(await readStream(roomId)).toHaveLength(2);
  });

  it('appends an ordinary event without closing the room', async () => {
    const roomId = await newRoom();
    const result = await engine.append(roomId, 'MEMBER_JOINED', 'p1', {
      displayName: 'Alice',
      colorSlot: 0,
    });
    expect(result.event).toMatchObject({
      type: 'member.joined',
      seq: 1,
      participantId: 'p1',
      actionId: null,
      payload: { displayName: 'Alice', colorSlot: 0 },
    });
    expect((await engine.snapshot(roomId)).status).toBe('ACTIVE');
  });

  it('appends an event without author', async () => {
    const roomId = await newRoom();
    const result = await engine.append(
      roomId,
      'ROOM_EXPIRED',
      null,
      {},
      {
        newStatus: 'EXPIRED',
      },
    );
    expect(result.event.participantId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
//  Concurrency and order
// ---------------------------------------------------------------------------

describe('concurrent commands', () => {
  it('gives 100 commands of 5 participants a contiguous seq and one single order', async () => {
    const roomId = await newRoom({
      width: 16,
      height: 16,
      paintableCells: 255,
      targetGrid: '0' + '1'.repeat(255),
    });
    const participants = ['p0', 'p1', 'p2', 'p3', 'p4'];
    const published = record(roomId);

    // Distinct cells: every command changes the grid, so none is a no-op.
    const results = await Promise.all(
      range(100).map((n) =>
        engine.paint(roomId, pick(participants, n), {
          opId: randomUUID(),
          actionId: `g${n}`,
          cells: [[n, 1 + (n % 3)]],
        }),
      ),
    );

    const seqs = results.map((result) =>
      result.kind === 'applied' ? result.seq : -1,
    );
    expect([...seqs].sort((a, b) => a - b)).toEqual(range(100));

    const stored = await readStream(roomId);
    expect(stored.map((event) => event.seq)).toEqual(range(100));
    expect(published.map((event) => event.seq)).toEqual(range(100));
    expect(published).toEqual(stored.map(toEventDto));
    expect(await engine.eventsSince(roomId, 0, 1000)).toEqual(published);
    expect((await engine.snapshot(roomId)).seq).toBe(100);
  });
});

// ---------------------------------------------------------------------------
//  eventsSince: PostgreSQL then the stream
// ---------------------------------------------------------------------------

describe('eventsSince', () => {
  const TOTAL = 10;
  const PERSISTED = 6;

  beforeEach(async () => {
    await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  });

  async function seedRoom(): Promise<{
    roomId: string;
    participantId: string;
  }> {
    const user = await testApp.prisma.user.create({
      data: { kind: 'GUEST', displayName: 'Alice' },
    });
    const puzzle = await testApp.prisma.puzzle.create({
      data: {
        slug: `puzzle-${randomBytes(4).toString('hex')}`,
        title: 'Test puzzle',
        difficulty: 1,
        width: 8,
        height: 8,
        colorCount: 3,
        paintableCells: 63,
        targetGrid: '0' + '1'.repeat(63),
        contentHash: randomBytes(32).toString('hex'),
        author: 'Test',
        license: 'ORIGINAL',
      },
    });
    const room = await testApp.prisma.room.create({
      data: { code: 'ABC234', puzzleId: puzzle.id },
    });
    const participant = await testApp.prisma.roomParticipant.create({
      data: {
        roomId: room.id,
        userId: user.id,
        displayName: 'Alice',
        colorSlot: 0,
        joinMethod: 'CREATOR',
        role: 'HOST',
      },
    });
    await engine.activate({
      roomId: room.id,
      puzzleId: puzzle.id,
      width: 8,
      height: 8,
      colorCount: 3,
      paintableCells: 63,
      targetGrid: '0' + '1'.repeat(63),
    });
    for (let n = 1; n <= TOTAL; n += 1) {
      await engine.paint(room.id, participant.id, {
        opId: randomUUID(),
        actionId: randomUUID(),
        cells: [[n, 1]],
      });
    }
    return { roomId: room.id, participantId: participant.id };
  }

  /** What the flusher will do: copy the first events to PostgreSQL, then trim the stream. */
  async function flushFirstEvents(roomId: string, count: number) {
    for (const event of (await readStream(roomId)).slice(0, count)) {
      await testApp.prisma.$executeRaw`
        INSERT INTO room_events
          (room_id, seq, epoch, type, participant_id, action_id, payload, occurred_at)
        VALUES
          (${roomId}::uuid, ${event.seq}, ${event.epoch}, ${event.type}::event_type,
           ${event.participantId}::uuid, ${event.actionId}::uuid,
           ${JSON.stringify(event.payload)}::jsonb, ${new Date(event.occurredAt)})`;
    }
    await testApp.redis.call(
      'XTRIM',
      roomKeys(roomId).events,
      'MINID',
      `${count + 1}-0`,
    );
  }

  it('reads the stream alone when nothing was trimmed', async () => {
    const { roomId } = await seedRoom();
    const events = await engine.eventsSince(roomId, 0, 100);
    expect(events.map((event) => event.seq)).toEqual(range(TOTAL));
    expect(events.every((event) => !('prev' in event.payload))).toBe(true);
  });

  it('continues from PostgreSQL into the stream when the stream was trimmed', async () => {
    const { roomId } = await seedRoom();
    const expected = await engine.eventsSince(roomId, 0, 100);
    await flushFirstEvents(roomId, PERSISTED);
    expect(await readStream(roomId)).toHaveLength(TOTAL - PERSISTED);

    expect(await engine.eventsSince(roomId, 0, 100)).toEqual(expected);
    expect(await engine.eventsSince(roomId, 3, 100)).toEqual(expected.slice(3));
  });

  it('reads the stream alone from the first event that it still holds', async () => {
    const { roomId } = await seedRoom();
    const expected = await engine.eventsSince(roomId, 0, 100);
    await flushFirstEvents(roomId, PERSISTED);

    expect(await engine.eventsSince(roomId, PERSISTED, 100)).toEqual(
      expected.slice(PERSISTED),
    );
    expect(await engine.eventsSince(roomId, 8, 100)).toEqual(expected.slice(8));
  });

  it('honours the limit across the boundary', async () => {
    const { roomId } = await seedRoom();
    const expected = await engine.eventsSince(roomId, 0, 100);
    await flushFirstEvents(roomId, PERSISTED);

    expect(await engine.eventsSince(roomId, 3, 5)).toEqual(
      expected.slice(3, 8),
    );
    expect(await engine.eventsSince(roomId, 0, 4)).toEqual(
      expected.slice(0, 4),
    );
  });

  it('returns nothing when the client is up to date or ahead', async () => {
    const { roomId } = await seedRoom();
    await flushFirstEvents(roomId, PERSISTED);
    expect(await engine.eventsSince(roomId, TOTAL, 100)).toEqual([]);
    expect(await engine.eventsSince(roomId, TOTAL + 5, 100)).toEqual([]);
  });

  it('refuses to return a journal that has a gap', async () => {
    const { roomId } = await seedRoom();
    // The stream lost its first events and PostgreSQL never received them.
    await testApp.redis.call('XTRIM', roomKeys(roomId).events, 'MINID', '7-0');
    await expect(engine.eventsSince(roomId, 0, 100)).rejects.toThrow(/gap/i);
  });

  it('refuses invalid arguments', async () => {
    const { roomId } = await seedRoom();
    await expect(engine.eventsSince(roomId, -1, 10)).rejects.toThrow(
      RangeError,
    );
    await expect(engine.eventsSince(roomId, 0, 0)).rejects.toThrow(RangeError);
    await expect(engine.eventsSince(roomId, 1.5, 10)).rejects.toThrow(
      RangeError,
    );
  });
});

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { parseStreamEntry } from '../../src/modules/engine/stream-entry.js';
import {
  FLUSH_CONSUMER,
  JournalFlusher,
} from '../../src/modules/journal/journal-flusher.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  bearer,
  createRoom,
  guest,
  http,
  puzzleIdOf,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let puzzleId = '';

const app = () => testApp.app;
const flusher = () => testApp.app.get(JournalFlusher);

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = await puzzleIdOf(testApp.prisma);
});

/** A real room (PostgreSQL and Redis) whose host is the only participant: its seq 1 is member.joined. */
async function hostedRoom() {
  const alice = await guest(app(), 'Alice');
  const { room, participant } = await createRoom(app(), alice, puzzleId);
  return { alice, room, participant };
}

// Disk puzzle: row 0 is "00111100" (cells 2 to 5 expect 1), row 1 is "01222210".
const paint = (
  roomId: string,
  participantId: string,
  cells: [number, number][],
) =>
  engine.paint(roomId, participantId, {
    opId: randomUUID(),
    actionId: randomUUID(),
    cells,
  });

const rowsOf = (roomId: string) =>
  testApp.prisma.roomEvent.findMany({
    where: { roomId },
    orderBy: { seq: 'asc' },
  });

const roomRow = (roomId: string) =>
  testApp.prisma.room.findUniqueOrThrow({ where: { id: roomId } });

async function pendingCount(roomId: string): Promise<unknown> {
  const summary = await testApp.redis.call(
    'XPENDING',
    roomKeys(roomId).events,
    'persist',
  );
  return Array.isArray(summary) ? summary[0] : undefined;
}

describe('flushing the stream to PostgreSQL', () => {
  it('copies the events, moves persisted_seq, acknowledges and trims the stream', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [
      [3, 1],
      [4, 2],
    ]);

    await flusher().drainRoom(room.id);

    const rows = await rowsOf(room.id);
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3]);
    expect(rows.map((row) => row.type)).toEqual([
      'MEMBER_JOINED',
      'CELLS_PAINTED',
      'CELLS_PAINTED',
    ]);
    // The journal keeps prev, the public event never shows it.
    expect(rows[2]?.payload).toEqual({
      cells: [
        [3, 1],
        [4, 2],
      ],
      prev: [0, 0],
    });
    expect(rows[2]?.participantId).toBe(participant.id);

    const stored = await roomRow(room.id);
    expect(stored.persistedSeq).toBe(3);
    expect(stored.correctCells).toBe(2);
    expect(await testApp.redis.xlen(roomKeys(room.id).events)).toBe(0);
    expect(await pendingCount(room.id)).toBe(0);
  });

  it('flushes every room of the active set', async () => {
    const first = await hostedRoom();
    const second = await hostedRoom();
    await paint(first.room.id, first.participant.id, [[2, 1]]);
    await paint(second.room.id, second.participant.id, [[3, 1]]);

    await flusher().drainAll();

    expect((await roomRow(first.room.id)).persistedSeq).toBe(2);
    expect((await roomRow(second.room.id)).persistedSeq).toBe(2);
  });

  it('moves last_activity_at on drawing events only', async () => {
    const { room, participant } = await hostedRoom();
    const old = new Date(Date.now() - 3_600_000);
    await testApp.prisma.room.update({
      where: { id: room.id },
      data: { lastActivityAt: old },
    });

    await flusher().drainRoom(room.id);
    expect((await roomRow(room.id)).lastActivityAt).toEqual(old);

    await paint(room.id, participant.id, [[2, 1]]);
    await flusher().drainRoom(room.id);
    expect((await roomRow(room.id)).lastActivityAt.getTime()).toBeGreaterThan(
      old.getTime(),
    );
  });

  it('accepts a batch that PostgreSQL already holds (crash before the acknowledgement)', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);

    // What a crashed flush leaves: the rows are committed, the stream is untouched.
    const entries = await testApp.redis.xrange(
      roomKeys(room.id).events,
      '-',
      '+',
    );
    for (const event of entries.map(parseStreamEntry)) {
      await testApp.prisma.$executeRaw`
        INSERT INTO room_events
          (room_id, seq, epoch, type, participant_id, action_id, payload, occurred_at)
        VALUES
          (${room.id}::uuid, ${event.seq}, ${event.epoch}, ${event.type}::event_type,
           ${event.participantId}::uuid, ${event.actionId}::uuid,
           ${JSON.stringify(event.payload)}::jsonb, ${new Date(event.occurredAt)})`;
    }

    await flusher().drainRoom(room.id);

    expect(await rowsOf(room.id)).toHaveLength(3);
    expect((await roomRow(room.id)).persistedSeq).toBe(3);
    expect(await testApp.redis.xlen(roomKeys(room.id).events)).toBe(0);
  });

  it('flushes the entries that a previous run delivered without acknowledging them', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await testApp.redis.call(
      'XREADGROUP',
      'GROUP',
      'persist',
      FLUSH_CONSUMER,
      'COUNT',
      10,
      'STREAMS',
      roomKeys(room.id).events,
      '>',
    );
    expect(await pendingCount(room.id)).toBe(2);

    await flusher().drainRoom(room.id);

    expect((await rowsOf(room.id)).map((row) => row.seq)).toEqual([1, 2]);
    expect(await pendingCount(room.id)).toBe(0);
  });

  it('refuses to persist a journal that has a gap, and leaves the entries pending', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);
    // The stream lost its first events and PostgreSQL never received them.
    await testApp.redis.call('XDEL', roomKeys(room.id).events, '1-0', '2-0');

    await expect(flusher().drainRoom(room.id)).rejects.toThrow(/gap/i);

    expect(await rowsOf(room.id)).toHaveLength(0);
    expect((await roomRow(room.id)).persistedSeq).toBe(0);
    expect(await pendingCount(room.id)).toBe(1);
  });
});

describe('the flush loop', () => {
  it('persists what is written while it runs, then stops', async () => {
    const { room, participant } = await hostedRoom();
    flusher().start();
    try {
      await paint(room.id, participant.id, [[2, 1]]);
      await paint(room.id, participant.id, [[3, 1]]);
      await vi.waitFor(
        async () => {
          expect((await rowsOf(room.id)).map((row) => row.seq)).toEqual([
            1, 2, 3,
          ]);
        },
        { timeout: 10_000, interval: 100 },
      );
      expect((await roomRow(room.id)).persistedSeq).toBe(3);
    } finally {
      await flusher().stop();
    }
  });

  it('flushes the closing event of a room that ends', async () => {
    const { alice, room, participant } = await hostedRoom();
    flusher().start();
    try {
      await paint(room.id, participant.id, [[2, 1]]);
      await http(app())
        .post(`/v1/rooms/${room.id}/end`)
        .set('Authorization', bearer(alice))
        .expect(204);
      await vi.waitFor(
        async () => {
          expect((await rowsOf(room.id)).map((row) => row.type)).toEqual([
            'MEMBER_JOINED',
            'CELLS_PAINTED',
            'ROOM_ENDED',
          ]);
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await flusher().stop();
    }
  });
});

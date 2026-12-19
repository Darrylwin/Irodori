import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { JournalFlusher } from '../../src/modules/journal/journal-flusher.js';
import {
  RedisRunGuard,
  RUN_ID_KEY,
} from '../../src/modules/journal/redis-run-guard.js';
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
const guard = () => testApp.app.get(RedisRunGuard);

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

const roomRow = (roomId: string) =>
  testApp.prisma.room.findUniqueOrThrow({ where: { id: roomId } });

const seqsOf = async (roomId: string) =>
  (
    await testApp.prisma.roomEvent.findMany({
      where: { roomId },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    })
  ).map((row) => row.seq);

/** Pretends that Redis is another process than the one the states belong to. */
const forgetRunId = () => testApp.redis.set(RUN_ID_KEY, 'old-run-id');

describe('the Redis restart guard', () => {
  it('writes the run id on a first start without room, then does nothing', async () => {
    expect(await guard().check()).toBe('recovered');
    const runId = await testApp.redis.get(RUN_ID_KEY);
    expect(runId).toMatch(/^[0-9a-f]{40}$/);
    expect(await guard().check()).toBe('unchanged');
    expect(await testApp.redis.get(RUN_ID_KEY)).toBe(runId);
  });

  it('keeps the live state, moves the epoch to PostgreSQL and Redis, and does nothing when nothing changed', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);
    const before = await engine.snapshot(room.id);
    await forgetRunId();

    expect(await guard().check()).toBe('recovered');

    const after = await engine.snapshot(room.id);
    expect(after).toEqual({ ...before, epoch: 1 });
    expect((await roomRow(room.id)).epoch).toBe(1);
    expect(await testApp.redis.get(RUN_ID_KEY)).toMatch(/^[0-9a-f]{40}$/);

    expect(await guard().check()).toBe('unchanged');
    expect((await roomRow(room.id)).epoch).toBe(1);
  });

  it('gives the new epoch to the next events', async () => {
    const { room, participant } = await hostedRoom();
    await forgetRunId();
    await guard().check();

    const result = await paint(room.id, participant.id, [[2, 1]]);
    expect(result).toMatchObject({ kind: 'applied', epoch: 1 });
  });

  it('creates a lost consumer group from the persisted seq, so no unflushed event is skipped', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);
    await testApp.redis.call(
      'XGROUP',
      'DESTROY',
      roomKeys(room.id).events,
      'persist',
    );
    await forgetRunId();

    await guard().check();
    await flusher().drainRoom(room.id);

    expect(await seqsOf(room.id)).toEqual([1, 2, 3]);
    expect((await roomRow(room.id)).persistedSeq).toBe(3);
  });

  it('rebuilds a room that Redis lost, from the journal, and the journal goes on without a gap', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);
    await paint(room.id, participant.id, [[4, 2]]);
    await flusher().drainRoom(room.id);
    // Written after the last flush: lost with Redis.
    await paint(room.id, participant.id, [[5, 1]]);
    await paint(room.id, participant.id, [[9, 1]]);

    await testApp.redis.flushdb();
    await forgetRunId();
    expect(await guard().check()).toBe('recovered');

    const snapshot = await engine.snapshot(room.id);
    expect(snapshot).toMatchObject({
      status: 'ACTIVE',
      seq: 4,
      epoch: 1,
      width: 8,
      height: 8,
      colorCount: 3,
      paintableCells: 52,
      correctCells: 2,
    });
    expect(snapshot.grid.charAt(2)).toBe('1');
    expect(snapshot.grid.charAt(3)).toBe('1');
    expect(snapshot.grid.charAt(4)).toBe('2');
    expect(snapshot.grid.charAt(5)).toBe('0');
    expect(snapshot.grid.charAt(9)).toBe('0');
    expect(await testApp.redis.sismember('rooms:active', room.id)).toBe(1);

    // The undo stack is lost with the rest.
    await expect(
      engine.undo(room.id, participant.id, { opId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'NOTHING_TO_UNDO' });

    const next = await paint(room.id, participant.id, [[5, 1]]);
    expect(next).toMatchObject({ kind: 'applied', seq: 5, epoch: 1 });
    await flusher().drainRoom(room.id);
    expect(await seqsOf(room.id)).toEqual([1, 2, 3, 4, 5]);
    expect((await roomRow(room.id)).persistedSeq).toBe(5);
  });

  it('rebuilds a room whose Redis seq is below what PostgreSQL persisted, dropping stale undo data', async () => {
    const { room, participant } = await hostedRoom();
    await paint(room.id, participant.id, [[2, 1]]);
    await paint(room.id, participant.id, [[3, 1]]);
    await flusher().drainRoom(room.id);
    // An older copy of the state came back: seq 1 although 3 were persisted.
    await testApp.redis.hset(roomKeys(room.id).meta, 'seq', 1);
    await forgetRunId();

    await guard().check();

    const snapshot = await engine.snapshot(room.id);
    expect(snapshot).toMatchObject({ seq: 3, epoch: 1, correctCells: 2 });
    expect(snapshot.grid.charAt(2)).toBe('1');
    expect(snapshot.grid.charAt(3)).toBe('1');
    await expect(
      engine.undo(room.id, participant.id, { opId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'NOTHING_TO_UNDO' });
  });

  it('leaves a room that is closed in PostgreSQL alone', async () => {
    const { alice, room } = await hostedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set('Authorization', bearer(alice))
      .expect(204);
    const before = await engine.snapshot(room.id);
    await forgetRunId();

    await guard().check();

    expect((await roomRow(room.id)).epoch).toBe(0);
    expect(await engine.snapshot(room.id)).toEqual(before);
  });

  it('fails loudly when the journal cannot rebuild a room, and keeps the old run id', async () => {
    const { room } = await hostedRoom();
    // PostgreSQL claims 3 persisted events that its journal does not hold.
    await testApp.prisma.room.update({
      where: { id: room.id },
      data: { persistedSeq: 3 },
    });
    await testApp.redis.flushdb();
    await forgetRunId();

    await expect(guard().check()).rejects.toThrow(/recovery failed for 1 room/);
    expect(await testApp.redis.get(RUN_ID_KEY)).toBe('old-run-id');
  });
});

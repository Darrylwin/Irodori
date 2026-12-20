import { join } from 'node:path';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { JournalFlusher } from '../../src/modules/journal/journal-flusher.js';
import {
  RedisRunGuard,
  RUN_ID_KEY,
} from '../../src/modules/journal/redis-run-guard.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { RoomLifecycleService } from '../../src/modules/rooms/room-lifecycle.service.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import { createRoom, guest, puzzleIdOf } from './helpers/rooms-api.js';
import { randomUUID } from 'node:crypto';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let puzzleId = '';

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

describe('recovery of a room whose closing was interrupted', () => {
  it('rebuilds it as closed, so that its closing can be finished', async () => {
    const alice = await guest(testApp.app, 'Alice');
    const { room, participant } = await createRoom(
      testApp.app,
      alice,
      puzzleId,
    );
    await engine.paint(room.id, participant.id, {
      opId: randomUUID(),
      actionId: randomUUID(),
      cells: [[2, 1]],
    });
    // The closing event reaches the journal, but the row of the room is never updated.
    await engine.append(
      room.id,
      'ROOM_ENDED',
      participant.id,
      {},
      { newStatus: 'ENDED' },
    );
    await testApp.app.get(JournalFlusher).drainRoom(room.id);
    expect(
      (await testApp.prisma.room.findUniqueOrThrow({ where: { id: room.id } }))
        .status,
    ).toBe('ACTIVE');

    await testApp.redis.flushdb();
    await testApp.redis.set(RUN_ID_KEY, 'old-run-id');
    await testApp.app.get(RedisRunGuard).check();

    expect((await engine.snapshot(room.id)).status).toBe('ENDED');
    expect(await engine.interruptedClosures()).toContain(room.id);

    await testApp.app.get(RoomLifecycleService).resumeInterrupted();

    const row = await testApp.prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(row).toMatchObject({ status: 'ENDED', persistedSeq: 3 });
    expect(
      await testApp.prisma.roomSnapshot.count({
        where: { roomId: room.id, reason: 'FINAL' },
      }),
    ).toBe(1);
    expect(await testApp.redis.sismember('rooms:active', room.id)).toBe(0);
  });
});

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import { createRoom, guest, puzzleIdOf } from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;

beforeAll(async () => {
  db = await startTestDatabase();
});

afterAll(async () => {
  await db.stop();
});

describe('journal lifecycle', () => {
  it('runs the guard at startup and persists the events written right before the shutdown', async () => {
    const testApp = await startTestApp(db.url, {
      rateLimit: false,
      journal: true,
    });
    await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
    const alice = await guest(testApp.app, 'Alice');
    const { room, participant } = await createRoom(
      testApp.app,
      alice,
      await puzzleIdOf(testApp.prisma),
    );
    const engine = testApp.app.get(RoomEngine);
    for (const cell of [2, 3, 4]) {
      await engine.paint(room.id, participant.id, {
        opId: randomUUID(),
        actionId: randomUUID(),
        cells: [[cell, 1]],
      });
    }

    await testApp.close();

    const rows = await db.prisma.roomEvent.findMany({
      where: { roomId: room.id },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    });
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3, 4]);
    expect(
      (await db.prisma.room.findUniqueOrThrow({ where: { id: room.id } }))
        .persistedSeq,
    ).toBe(4);
  });
});

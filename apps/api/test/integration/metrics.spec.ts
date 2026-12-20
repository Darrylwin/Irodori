import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { MetricsService } from '../../src/modules/jobs/metrics.service.js';
import { PresenceService } from '../../src/modules/presence/presence.service.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import { createRoom, guest, puzzleIdOf } from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let metrics: MetricsService;
let presence: PresenceService;
let puzzleId = '';

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
  metrics = testApp.app.get(MetricsService);
  presence = testApp.app.get(PresenceService);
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

const paint = (roomId: string, participantId: string, cell: number) =>
  engine.paint(roomId, participantId, {
    opId: randomUUID(),
    actionId: randomUUID(),
    cells: [[cell, 1]],
  });

describe('MetricsService', () => {
  it('counts the rooms, the connected participants and the events that wait in the streams', async () => {
    const alice = await guest(testApp.app, 'Alice');
    const { room, participant } = await createRoom(
      testApp.app,
      alice,
      puzzleId,
    );
    await presence.connect(room.id, participant.id);
    for (const cell of [2, 3, 4]) await paint(room.id, participant.id, cell);

    const sample = await metrics.sample();

    // The journal flush is off in this test: member.joined and three paintings still wait.
    expect(sample).toEqual({
      rooms: 1,
      connected: 1,
      streamBacklog: 4,
      eventsPerSecond: null,
    });
  });

  it('derives the events per second from two samples', async () => {
    const alice = await guest(testApp.app, 'Alice');
    const { room, participant } = await createRoom(
      testApp.app,
      alice,
      puzzleId,
    );
    await paint(room.id, participant.id, 2);
    const start = Date.now();
    await metrics.sample(start);

    await paint(room.id, participant.id, 3);
    await paint(room.id, participant.id, 4);
    const second = await metrics.sample(start + 2_000);

    expect(second.eventsPerSecond).toBe(1);
  });

  it('samples an empty set of rooms', async () => {
    expect(await metrics.sample()).toEqual({
      rooms: 0,
      connected: 0,
      streamBacklog: 0,
      eventsPerSecond: null,
    });
  });
});

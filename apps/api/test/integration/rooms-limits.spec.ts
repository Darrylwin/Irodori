import { join } from 'node:path';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  account,
  createRoom,
  errorCode,
  guest,
  joinWithCode,
  puzzleIdOf,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let testApp: TestApp;

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: true });
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
});

describe('room code attempts', () => {
  it('locks a user after 5 wrong codes, even for the right code, with Retry-After', async () => {
    const alice = await guest(testApp.app, 'Alice');
    const bob = await account(testApp.app, 'bob@example.com', 'Bob');
    const { room } = await createRoom(
      testApp.app,
      alice,
      await puzzleIdOf(testApp.prisma),
    );

    for (let n = 0; n < 5; n += 1) {
      const wrong = await joinWithCode(testApp.app, bob, 'ZZZZZZ').expect(404);
      expect(errorCode(wrong.body)).toBe('CODE_INVALID');
    }
    const locked = await joinWithCode(testApp.app, bob, 'ZZZZZZ').expect(429);
    expect(errorCode(locked.body)).toBe('RATE_LIMITED');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);

    await joinWithCode(testApp.app, bob, room.code).expect(429);
  });

  it('counts consecutive failures only: a right code resets the counter', async () => {
    const alice = await guest(testApp.app, 'Alice');
    const bob = await account(testApp.app, 'bob@example.com', 'Bob');
    const { room } = await createRoom(
      testApp.app,
      alice,
      await puzzleIdOf(testApp.prisma),
    );

    for (let n = 0; n < 4; n += 1) {
      await joinWithCode(testApp.app, bob, 'ZZZZZZ').expect(404);
    }
    await joinWithCode(testApp.app, bob, room.code).expect(201);
    for (let n = 0; n < 4; n += 1) {
      await joinWithCode(testApp.app, bob, 'ZZZZZZ').expect(404);
    }
  });
});

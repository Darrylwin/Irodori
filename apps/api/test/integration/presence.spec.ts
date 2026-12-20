import { randomUUID } from 'node:crypto';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { PresenceService } from '../../src/modules/presence/presence.service.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

let db: TestDatabase;
let testApp: TestApp;
let presence: PresenceService;

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  presence = testApp.app.get(PresenceService);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.redis.flushdb();
});

describe('PresenceService', () => {
  it('lists a connected participant and clears his absence', async () => {
    const roomId = randomUUID();
    await testApp.redis.hset(roomKeys(roomId).absent, 'p1', 123);

    await presence.connect(roomId, 'p1');

    expect(await presence.list(roomId)).toEqual(['p1']);
    expect(await testApp.redis.hexists(roomKeys(roomId).absent, 'p1')).toBe(0);
  });

  it('removes him on disconnection and notes the start of the absence once', async () => {
    const roomId = randomUUID();
    await presence.connect(roomId, 'p1');

    await presence.disconnect(roomId, 'p1');
    const first = await testApp.redis.hget(roomKeys(roomId).absent, 'p1');
    expect(await presence.list(roomId)).toEqual([]);
    expect(Number(first)).toBeGreaterThan(0);

    await new Promise<void>((done) => setTimeout(done, 20));
    await presence.disconnect(roomId, 'p1');
    expect(await testApp.redis.hget(roomKeys(roomId).absent, 'p1')).toBe(first);
  });

  it('stops counting an entry that nobody refreshed, and refresh brings it back', async () => {
    const roomId = randomUUID();
    await testApp.redis.zadd(
      roomKeys(roomId).presence,
      Date.now() - 1000,
      'p1',
    );
    expect(await presence.list(roomId)).toEqual([]);

    await presence.refresh(roomId, ['p1']);
    expect(await presence.list(roomId)).toEqual(['p1']);
  });

  it('keeps the rooms apart and accepts an empty refresh', async () => {
    const first = randomUUID();
    const second = randomUUID();
    await presence.connect(first, 'p1');
    await presence.refresh(second, []);
    expect(await presence.list(second)).toEqual([]);
  });

  it('sweeps expired entries and notes the absence of the participants that are not connected', async () => {
    const roomId = randomUUID();
    await presence.connect(roomId, 'p1');
    await testApp.redis.zadd(
      roomKeys(roomId).presence,
      Date.now() - 1000,
      'p2',
    );

    const state = await presence.sweep(roomId, ['p1', 'p2', 'p3']);

    expect(Array.from(state.present)).toEqual(['p1']);
    expect(
      Array.from(state.absentSince.keys()).sort((a, b) => a.localeCompare(b)),
    ).toEqual(['p2', 'p3']);
    expect(
      await testApp.redis.zscore(roomKeys(roomId).presence, 'p2'),
    ).toBeNull();

    const first = state.absentSince.get('p3');
    const again = await presence.sweep(roomId, ['p3'], Date.now() + 5_000);
    expect(again.absentSince.get('p3')).toBe(first);
  });

  it('tells whether a participant is connected at a given instant', async () => {
    const roomId = randomUUID();
    await presence.connect(roomId, 'p1');
    expect(await presence.isPresent(roomId, 'p1')).toBe(true);
    expect(await presence.isPresent(roomId, 'p1', Date.now() + 3_600_000)).toBe(
      false,
    );
    expect(await presence.isPresent(roomId, 'p2')).toBe(false);
  });
});

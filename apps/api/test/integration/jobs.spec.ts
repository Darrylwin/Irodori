import { join } from 'node:path';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { BotService } from '../../src/modules/bot/bot.service.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { MaintenanceService } from '../../src/modules/jobs/maintenance.service.js';
import { RoomSweepService } from '../../src/modules/jobs/room-sweep.service.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  account,
  bearer,
  createRoom,
  guest,
  http,
  joinedSchema,
  joinWithCode,
  puzzleIdOf,
  type TestUser,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');
const DAY_MS = 86_400_000;

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let sweep: RoomSweepService;
let maintenance: MaintenanceService;
let bot: BotService;
let puzzleId = '';

const app = () => testApp.app;
const as = (user: TestUser) => ({ Authorization: bearer(user) });
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
  sweep = testApp.app.get(RoomSweepService);
  maintenance = testApp.app.get(MaintenanceService);
  bot = testApp.app.get(BotService);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await bot.stop();
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = await puzzleIdOf(testApp.prisma);
});

async function twoPlayers() {
  const alice = await guest(app(), 'Alice');
  const bob = await account(app(), 'bob@example.com', 'Bob');
  const created = await createRoom(app(), alice, puzzleId);
  const joined = joinedSchema.parse(
    (await joinWithCode(app(), bob, created.room.code).expect(201)).body,
  );
  return {
    alice,
    bob,
    room: created.room,
    aliceId: created.participant.id,
    bobId: joined.participant.id,
  };
}

/** Connected until `until` (ms), without any socket. */
const connectedUntil = (roomId: string, participantId: string, until: number) =>
  testApp.redis.zadd(roomKeys(roomId).presence, until, participantId);

const participant = (id: string) =>
  testApp.prisma.roomParticipant.findUniqueOrThrow({ where: { id } });

describe('hand over of the host role', () => {
  it('goes to a connected player once the host was absent for 60 seconds', async () => {
    const { room, aliceId, bobId } = await twoPlayers();
    const start = Date.now();
    await connectedUntil(room.id, bobId, start + 3_600_000);

    await sweep.sweep(start);
    await sweep.sweep(start + 59_000);
    expect((await participant(aliceId)).role).toBe('HOST');

    await sweep.sweep(start + 61_000);
    expect(await participant(aliceId)).toMatchObject({
      role: 'PLAYER',
      status: 'ACTIVE',
    });
    expect((await participant(bobId)).role).toBe('HOST');

    const events = await engine.eventsSince(room.id, 0, 1_000);
    const changed = events.filter((event) => event.type === 'host.changed');
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({
      participantId: bobId,
      payload: { previousHostId: aliceId, reason: 'HOST_TIMEOUT' },
    });
  });

  it('keeps the host when nobody else is connected', async () => {
    const { room, aliceId } = await twoPlayers();
    const start = Date.now();
    await sweep.sweep(start);
    await sweep.sweep(start + 120_000);
    expect((await participant(aliceId)).role).toBe('HOST');
    expect(
      (await engine.eventsSince(room.id, 0, 1_000)).filter(
        (event) => event.type === 'host.changed',
      ),
    ).toHaveLength(0);
  });
});

describe('absence of a member', () => {
  it('makes a member leave after 30 minutes, and counts only from his last return', async () => {
    const { bob, room, aliceId, bobId } = await twoPlayers();
    const start = Date.now();
    await connectedUntil(room.id, aliceId, start + 3_600_000);

    await sweep.sweep(start);
    await sweep.sweep(start + 1_800_001);

    expect(await participant(bobId)).toMatchObject({ status: 'LEFT' });
    const events = await engine.eventsSince(room.id, 0, 1_000);
    expect(
      events.filter((event) => event.type === 'member.left').at(-1),
    ).toMatchObject({ participantId: bobId, payload: { reason: 'TIMEOUT' } });

    // An old absence stays in Redis: it must not count after a return.
    await testApp.redis.hset(
      roomKeys(room.id).absent,
      bobId,
      start - 7_200_000,
    );
    await http(app())
      .post(`/v1/rooms/${room.id}/rejoin`)
      .set(as(bob))
      .expect(200);
    await sweep.sweep(Date.now() + 1_000);
    expect(await participant(bobId)).toMatchObject({ status: 'ACTIVE' });
  });
});

describe('maintenance', () => {
  it('expires a room nobody played for a day, unless somebody is connected', async () => {
    const alice = await guest(app(), 'Alice');
    const carol = await guest(app(), 'Carol');
    const idle = await createRoom(app(), alice, puzzleId);
    const watched = await createRoom(app(), carol, puzzleId);
    await testApp.prisma.room.updateMany({
      where: { id: { in: [idle.room.id, watched.room.id] } },
      data: { lastActivityAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    await connectedUntil(
      watched.room.id,
      watched.participant.id,
      Date.now() + 60_000,
    );

    expect(await maintenance.expireIdleRooms(Date.now())).toBe(1);

    expect(
      (
        await testApp.prisma.room.findUniqueOrThrow({
          where: { id: idle.room.id },
        })
      ).status,
    ).toBe('EXPIRED');
    expect(
      (
        await testApp.prisma.room.findUniqueOrThrow({
          where: { id: watched.room.id },
        })
      ).status,
    ).toBe('ACTIVE');
    const last = await testApp.prisma.roomEvent.findFirstOrThrow({
      where: { roomId: idle.room.id },
      orderBy: { seq: 'desc' },
    });
    expect(last.type).toBe('ROOM_EXPIRED');
  });

  it('deletes the journal once its retention ended and keeps the result', async () => {
    const { alice, room, aliceId } = await twoPlayers();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    expect(await maintenance.purgeJournals(Date.now())).toBe(0);

    await testApp.prisma.room.update({
      where: { id: room.id },
      data: { journalExpiresAt: new Date(Date.now() - 1_000) },
    });
    expect(await maintenance.purgeJournals(Date.now())).toBe(1);

    expect(
      await testApp.prisma.roomEvent.count({ where: { roomId: room.id } }),
    ).toBe(0);
    const row = await testApp.prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(row.journalPurgedAt).not.toBeNull();
    expect(
      await testApp.prisma.roomSnapshot.count({
        where: { roomId: room.id, reason: 'FINAL' },
      }),
    ).toBe(1);
    expect((await participant(aliceId)).stats).not.toBeNull();
    expect(await maintenance.purgeJournals(Date.now())).toBe(0);
  });

  it('removes the sessions that ended more than a week ago, and only those', async () => {
    const old = await guest(app(), 'Old');
    const recent = await guest(app(), 'Recent');
    const live = await guest(app(), 'Live');
    await testApp.prisma.session.updateMany({
      where: { userId: old.id },
      data: { revokedAt: daysAgo(8) },
    });
    await testApp.prisma.session.updateMany({
      where: { userId: recent.id },
      data: { revokedAt: daysAgo(1) },
    });

    expect(await maintenance.purgeSessions(Date.now())).toBe(1);

    const count = (userId: string) =>
      testApp.prisma.session.count({ where: { userId } });
    expect(await count(old.id)).toBe(0);
    expect(await count(recent.id)).toBe(1);
    expect(await count(live.id)).toBe(1);
  });

  it('anonymizes the inactive guests that have a history and removes those that have none', async () => {
    const never = await guest(app(), 'Never');
    const played = await guest(app(), 'Played');
    const playing = await guest(app(), 'Playing');
    const recent = await guest(app(), 'Recent');
    const finished = await createRoom(app(), played, puzzleId);
    await http(app())
      .post(`/v1/rooms/${finished.room.id}/end`)
      .set(as(played))
      .expect(204);
    await createRoom(app(), playing, puzzleId);
    await testApp.prisma.user.updateMany({
      where: { id: { in: [never.id, played.id, playing.id] } },
      data: { lastSeenAt: daysAgo(100) },
    });

    expect(await maintenance.anonymizeInactiveGuests(Date.now())).toEqual({
      deleted: 1,
      anonymized: 1,
    });

    expect(
      await testApp.prisma.user.findUnique({ where: { id: never.id } }),
    ).toBeNull();
    const anonymized = await testApp.prisma.user.findUniqueOrThrow({
      where: { id: played.id },
    });
    expect(anonymized.displayName).toBe('Joueur anonyme');
    expect(anonymized.anonymizedAt).not.toBeNull();
    expect(
      await testApp.prisma.session.count({ where: { userId: played.id } }),
    ).toBe(0);
    for (const kept of [playing, recent]) {
      const row = await testApp.prisma.user.findUniqueOrThrow({
        where: { id: kept.id },
      });
      expect(row.anonymizedAt).toBeNull();
    }
  });
});

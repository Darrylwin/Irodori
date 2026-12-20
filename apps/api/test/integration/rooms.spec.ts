import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { parseStreamEntry } from '../../src/modules/engine/stream-entry.js';
import { ROOM_CODE_PATTERN } from '../../src/protocol/rooms.schemas.js';
import { join } from 'node:path';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  account,
  bearer,
  createRoom,
  errorCode,
  guest,
  http,
  joinedSchema,
  joinWithCode,
  puzzleIdOf,
  roomSchema,
  type TestUser,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

const pageSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      puzzle: z.object({
        id: z.string(),
        title: z.string(),
        width: z.number(),
        height: z.number(),
      }),
      correctCells: z.number(),
      paintableCells: z.number(),
      memberCount: z.number(),
      createdAt: z.string(),
      closedAt: z.string().nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
});

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let puzzleId = '';

const app = () => testApp.app;
const as = (user: TestUser) => ({ Authorization: bearer(user) });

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
  // TRUNCATE does not fire the row level triggers (published puzzles, journal).
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = await puzzleIdOf(testApp.prisma);
});

async function readEvents(roomId: string) {
  const entries = await testApp.redis.xrange(roomKeys(roomId).events, '-', '+');
  return entries.map(parseStreamEntry);
}

const eventTypes = async (roomId: string) =>
  (await readEvents(roomId)).map((event) => event.type);

const hostOf = (user: TestUser, maxPlayers?: number) =>
  createRoom(app(), user, puzzleId, maxPlayers);

// ---------------------------------------------------------------------------
//  Creation
// ---------------------------------------------------------------------------

describe('POST /v1/rooms', () => {
  it('creates the room, its host and the live state', async () => {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await hostOf(alice);

    expect(room).toMatchObject({
      status: 'ACTIVE',
      mode: 'COLOR_BY_NUMBERS',
      puzzleId,
      maxPlayers: 5,
      correctCells: 0,
      paintableCells: 52,
      epoch: 0,
      hostParticipantId: participant.id,
      closedAt: null,
    });
    expect(room.code).toMatch(ROOM_CODE_PATTERN);
    expect(participant).toMatchObject({
      kind: 'HUMAN',
      role: 'HOST',
      status: 'ACTIVE',
      displayName: 'Alice',
      colorSlot: 0,
    });
    expect(room.members).toEqual([participant]);

    expect(await engine.exists(room.id)).toBe(true);
    expect(await testApp.redis.sismember('rooms:active', room.id)).toBe(1);
    const events = await readEvents(room.id);
    expect(events.map((event) => event.type)).toEqual(['MEMBER_JOINED']);
    expect(events[0]).toMatchObject({
      participantId: participant.id,
      payload: {
        displayName: 'Alice',
        colorSlot: 0,
        kind: 'HUMAN',
        joinMethod: 'CREATOR',
        rejoined: false,
      },
    });
  });

  it('accepts a smaller room and refuses invalid sizes and unknown fields', async () => {
    const alice = await guest(app(), 'Alice');
    expect((await hostOf(alice, 3)).room.maxPlayers).toBe(3);

    for (const body of [
      { puzzleId, maxPlayers: 0 },
      { puzzleId, maxPlayers: 6 },
      { puzzleId, status: 'ENDED' },
      {},
    ]) {
      const response = await http(app())
        .post('/v1/rooms')
        .set(as(alice))
        .send(body)
        .expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    }
  });

  it('answers NOT_FOUND for an unknown puzzle and for a DRAFT one', async () => {
    const alice = await guest(app(), 'Alice');
    const draft = await testApp.prisma.puzzle.create({
      data: {
        slug: 'draft-one',
        title: 'Draft',
        difficulty: 1,
        width: 8,
        height: 8,
        colorCount: 2,
        paintableCells: 64,
        targetGrid: '1'.repeat(64),
        contentHash: randomBytes(32).toString('hex'),
        author: 'Test',
        license: 'ORIGINAL',
      },
    });
    for (const id of [randomUUID(), draft.id]) {
      const response = await http(app())
        .post('/v1/rooms')
        .set(as(alice))
        .send({ puzzleId: id })
        .expect(404);
      expect(errorCode(response.body)).toBe('NOT_FOUND');
    }
  });

  it('requires authentication', async () => {
    await http(app()).post('/v1/rooms').send({ puzzleId }).expect(401);
  });

  it('refuses a sixth active hosted room, and frees a place when one ends', async () => {
    const alice = await guest(app(), 'Alice');
    const first = await hostOf(alice);
    for (let n = 1; n < 5; n += 1) await hostOf(alice);

    const refused = await http(app())
      .post('/v1/rooms')
      .set(as(alice))
      .send({ puzzleId })
      .expect(409);
    expect(errorCode(refused.body)).toBe('TOO_MANY_ROOMS');

    await http(app())
      .post(`/v1/rooms/${first.room.id}/end`)
      .set(as(alice))
      .expect(204);
    await hostOf(alice);
  });

  it('never gives the reserved name of the bot to a human', async () => {
    const mallory = await guest(app(), 'Bot Irodori');
    const { participant } = await hostOf(mallory);
    expect(participant.displayName).toBe('Bot Irodori2');
  });
});

// ---------------------------------------------------------------------------
//  Join by code
// ---------------------------------------------------------------------------

describe('POST /v1/rooms/join', () => {
  it('lets an account join, whatever the case of the code', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room } = await hostOf(alice);

    const response = await joinWithCode(
      app(),
      bob,
      room.code.toLowerCase(),
    ).expect(201);
    const joined = joinedSchema.parse(response.body);

    expect(joined.participant).toMatchObject({
      role: 'PLAYER',
      displayName: 'Bob',
      colorSlot: 1,
    });
    expect(joined.room.members.map((member) => member.displayName)).toEqual([
      'Alice',
      'Bob',
    ]);
    const events = await readEvents(room.id);
    expect(events.map((event) => event.type)).toEqual([
      'MEMBER_JOINED',
      'MEMBER_JOINED',
    ]);
    expect(events[1]?.payload).toEqual({
      displayName: 'Bob',
      colorSlot: 1,
      kind: 'HUMAN',
      joinMethod: 'ROOM_CODE',
      rejoined: false,
    });
  });

  it('refuses a guest', async () => {
    const alice = await guest(app(), 'Alice');
    const mallory = await guest(app(), 'Mallory');
    const { room } = await hostOf(alice);
    const response = await joinWithCode(app(), mallory, room.code).expect(403);
    expect(errorCode(response.body)).toBe('FORBIDDEN');
  });

  it('answers CODE_INVALID for an unknown code and VALIDATION_FAILED for a malformed one', async () => {
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const unknown = await joinWithCode(app(), bob, 'ZZZZZZ').expect(404);
    expect(errorCode(unknown.body)).toBe('CODE_INVALID');
    const malformed = await joinWithCode(app(), bob, 'ILO').expect(400);
    expect(errorCode(malformed.body)).toBe('VALIDATION_FAILED');
  });

  it('refuses a full room and a closed room', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const carol = await account(app(), 'carol@example.com', 'Carol');
    const { room } = await hostOf(alice, 2);

    await joinWithCode(app(), bob, room.code).expect(201);
    const full = await joinWithCode(app(), carol, room.code).expect(409);
    expect(errorCode(full.body)).toBe('ROOM_FULL');

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    const closed = await joinWithCode(app(), carol, room.code).expect(409);
    expect(errorCode(closed.body)).toBe('ROOM_CLOSED');
  });

  it('treats a member who joins again as a return: same row, no second event', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room } = await hostOf(alice);

    const first = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );
    const second = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );

    expect(second.participant.id).toBe(first.participant.id);
    expect(
      await testApp.prisma.roomParticipant.count({
        where: { roomId: room.id },
      }),
    ).toBe(2);
    expect(await eventTypes(room.id)).toEqual([
      'MEMBER_JOINED',
      'MEMBER_JOINED',
    ]);
  });

  it('suffixes a name that is already taken in the room, whatever its case', async () => {
    const alice = await guest(app(), 'Alice');
    const other = await account(app(), 'other@example.com', 'alice');
    const { room } = await hostOf(alice);
    const joined = joinedSchema.parse(
      (await joinWithCode(app(), other, room.code).expect(201)).body,
    );
    expect(joined.participant.displayName).toBe('alice2');
  });
});

// ---------------------------------------------------------------------------
//  Reading
// ---------------------------------------------------------------------------

describe('GET /v1/rooms/:id', () => {
  it('shows the room, with its code, to a member', async () => {
    const alice = await guest(app(), 'Alice');
    const { room } = await hostOf(alice);
    const response = await http(app())
      .get(`/v1/rooms/${room.id}`)
      .set(as(alice))
      .expect(200);
    expect(roomSchema.parse(response.body)).toEqual(room);
  });

  it('answers NOT_A_MEMBER to a stranger and for an unknown room, with the same body', async () => {
    const alice = await guest(app(), 'Alice');
    const mallory = await guest(app(), 'Mallory');
    const { room } = await hostOf(alice);

    const stranger = await http(app())
      .get(`/v1/rooms/${room.id}`)
      .set(as(mallory))
      .expect(403);
    const unknown = await http(app())
      .get(`/v1/rooms/${randomUUID()}`)
      .set(as(mallory))
      .expect(403);
    expect(errorCode(stranger.body)).toBe('NOT_A_MEMBER');
    expect(unknown.body).toEqual(stranger.body);
  });

  it('refuses a malformed id and a missing token', async () => {
    const alice = await guest(app(), 'Alice');
    const response = await http(app())
      .get('/v1/rooms/not-a-uuid')
      .set(as(alice))
      .expect(400);
    expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    await http(app()).get(`/v1/rooms/${randomUUID()}`).expect(401);
  });
});

describe('GET /v1/rooms/mine', () => {
  it('lists my rooms, newest first, in pages, with the status filter', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const first = await hostOf(alice);
    const second = await hostOf(alice);
    const third = await hostOf(alice);
    await joinWithCode(app(), bob, second.room.code).expect(201);

    const page1 = pageSchema.parse(
      (
        await http(app())
          .get('/v1/rooms/mine?limit=2')
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(page1.items.map((item) => item.id)).toEqual([
      third.room.id,
      second.room.id,
    ]);
    expect(page1.items[1]).toMatchObject({
      status: 'ACTIVE',
      memberCount: 2,
      paintableCells: 52,
      puzzle: { id: puzzleId, width: 8, height: 8 },
    });
    expect(page1.nextCursor).not.toBeNull();

    const page2 = pageSchema.parse(
      (
        await http(app())
          .get('/v1/rooms/mine')
          .query({ limit: '2', cursor: page1.nextCursor ?? '' })
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(page2.items.map((item) => item.id)).toEqual([first.room.id]);
    expect(page2.nextCursor).toBeNull();

    await http(app())
      .post(`/v1/rooms/${first.room.id}/end`)
      .set(as(alice))
      .expect(204);
    const active = pageSchema.parse(
      (
        await http(app())
          .get('/v1/rooms/mine?status=active')
          .set(as(alice))
          .expect(200)
      ).body,
    );
    const closed = pageSchema.parse(
      (
        await http(app())
          .get('/v1/rooms/mine?status=closed')
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(active.items.map((item) => item.id)).toEqual([
      third.room.id,
      second.room.id,
    ]);
    expect(closed.items.map((item) => item.id)).toEqual([first.room.id]);
    expect(closed.items[0]?.closedAt).not.toBeNull();

    const bobs = pageSchema.parse(
      (await http(app()).get('/v1/rooms/mine').set(as(bob)).expect(200)).body,
    );
    expect(bobs.items.map((item) => item.id)).toEqual([second.room.id]);
  });

  it('does not list a room whose participant was removed', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room, participant } = await hostOf(alice);
    const joined = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );
    await http(app())
      .post(`/v1/rooms/${room.id}/members/${joined.participant.id}/remove`)
      .set(as(alice))
      .expect(204);
    expect(participant.role).toBe('HOST');

    const bobs = pageSchema.parse(
      (await http(app()).get('/v1/rooms/mine').set(as(bob)).expect(200)).body,
    );
    expect(bobs.items).toEqual([]);
  });

  it.each(['cursor=garbage', 'limit=0', 'limit=51', 'status=all', 'x=1'])(
    'refuses the query "%s"',
    async (query) => {
      const alice = await guest(app(), 'Alice');
      const response = await http(app())
        .get(`/v1/rooms/mine?${query}`)
        .set(as(alice))
        .expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    },
  );
});

// ---------------------------------------------------------------------------
//  Leave and return
// ---------------------------------------------------------------------------

describe('leaving and coming back', () => {
  it('gives the same row back, with another color when the old one was taken', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const carol = await account(app(), 'carol@example.com', 'Carol');
    const dave = await account(app(), 'dave@example.com', 'Dave');
    const { room } = await hostOf(alice);

    const bobJoined = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );
    await joinWithCode(app(), carol, room.code).expect(201);
    expect(bobJoined.participant.colorSlot).toBe(1);

    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(bob))
      .expect(204);
    const daveJoined = joinedSchema.parse(
      (await joinWithCode(app(), dave, room.code).expect(201)).body,
    );
    expect(daveJoined.participant.colorSlot).toBe(1);

    const back = joinedSchema.parse(
      (
        await http(app())
          .post(`/v1/rooms/${room.id}/rejoin`)
          .set(as(bob))
          .expect(200)
      ).body,
    );
    expect(back.participant).toMatchObject({
      id: bobJoined.participant.id,
      status: 'ACTIVE',
      role: 'PLAYER',
      colorSlot: 3,
    });
    expect(
      await testApp.prisma.roomParticipant.count({
        where: { roomId: room.id, userId: bob.id },
      }),
    ).toBe(1);

    const events = await readEvents(room.id);
    expect(events.map((event) => event.type)).toEqual([
      'MEMBER_JOINED',
      'MEMBER_JOINED',
      'MEMBER_JOINED',
      'MEMBER_LEFT',
      'MEMBER_JOINED',
      'MEMBER_JOINED',
    ]);
    expect(events[3]).toMatchObject({
      participantId: bobJoined.participant.id,
      payload: { reason: 'LEFT' },
    });
    expect(events[5]?.payload).toMatchObject({ colorSlot: 3, rejoined: true });
  });

  it('refuses the return when the room is full', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const carol = await account(app(), 'carol@example.com', 'Carol');
    const { room } = await hostOf(alice, 2);

    await joinWithCode(app(), bob, room.code).expect(201);
    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(bob))
      .expect(204);
    await joinWithCode(app(), carol, room.code).expect(201);

    const response = await http(app())
      .post(`/v1/rooms/${room.id}/rejoin`)
      .set(as(bob))
      .expect(409);
    expect(errorCode(response.body)).toBe('ROOM_FULL');
  });

  it('passes the host role to the member who joined first when the host leaves', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const carol = await account(app(), 'carol@example.com', 'Carol');
    const { room, participant: host } = await hostOf(alice);
    const bobJoined = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );
    await joinWithCode(app(), carol, room.code).expect(201);

    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(alice))
      .expect(204);

    const seen = roomSchema.parse(
      (await http(app()).get(`/v1/rooms/${room.id}`).set(as(bob)).expect(200))
        .body,
    );
    expect(seen.hostParticipantId).toBe(bobJoined.participant.id);
    expect(seen.members.map((member) => member.displayName)).toEqual([
      'Bob',
      'Carol',
    ]);

    const row = await testApp.prisma.roomParticipant.findUniqueOrThrow({
      where: { id: host.id },
    });
    expect(row).toMatchObject({ status: 'LEFT', role: 'PLAYER' });
    expect(row.leftAt).not.toBeNull();

    const events = await readEvents(room.id);
    expect(events.slice(-2).map((event) => event.type)).toEqual([
      'MEMBER_LEFT',
      'HOST_CHANGED',
    ]);
    expect(events.at(-1)).toMatchObject({
      participantId: bobJoined.participant.id,
      payload: { previousHostId: host.id, reason: 'HOST_LEFT' },
    });

    // The old host comes back as an ordinary player: the room has a host again.
    const back = joinedSchema.parse(
      (
        await http(app())
          .post(`/v1/rooms/${room.id}/rejoin`)
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(back.participant.role).toBe('PLAYER');
    expect(back.room.hostParticipantId).toBe(bobJoined.participant.id);
  });

  it('leaves the room without host when nobody can take the role, and gives it to who comes back', async () => {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await hostOf(alice);

    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(alice))
      .expect(204);
    expect(await eventTypes(room.id)).toEqual(['MEMBER_JOINED', 'MEMBER_LEFT']);

    const back = joinedSchema.parse(
      (
        await http(app())
          .post(`/v1/rooms/${room.id}/rejoin`)
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(back.participant).toMatchObject({
      id: participant.id,
      role: 'HOST',
    });
    expect(back.room.hostParticipantId).toBe(participant.id);

    const events = await readEvents(room.id);
    expect(events.slice(-2).map((event) => event.type)).toEqual([
      'MEMBER_JOINED',
      'HOST_CHANGED',
    ]);
    expect(events.at(-1)?.payload).toEqual({
      previousHostId: null,
      reason: 'NO_HOST',
    });
  });

  it('answers NOT_A_MEMBER to a member who left, on a route that needs a seat', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room } = await hostOf(alice);
    await joinWithCode(app(), bob, room.code).expect(201);
    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(bob))
      .expect(204);

    const response = await http(app())
      .get(`/v1/rooms/${room.id}`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(response.body)).toBe('NOT_A_MEMBER');
  });

  it('refuses to leave a closed room', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room } = await hostOf(alice);
    await joinWithCode(app(), bob, room.code).expect(201);
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const response = await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(bob))
      .expect(409);
    expect(errorCode(response.body)).toBe('ROOM_CLOSED');
  });
});

// ---------------------------------------------------------------------------
//  Removing
// ---------------------------------------------------------------------------

describe('removing a member', () => {
  it('removes the member for good', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room, participant: host } = await hostOf(alice);
    const bobJoined = joinedSchema.parse(
      (await joinWithCode(app(), bob, room.code).expect(201)).body,
    );

    await http(app())
      .post(`/v1/rooms/${room.id}/members/${bobJoined.participant.id}/remove`)
      .set(as(alice))
      .expect(204);

    const row = await testApp.prisma.roomParticipant.findUniqueOrThrow({
      where: { id: bobJoined.participant.id },
    });
    expect(row).toMatchObject({ status: 'REMOVED', removedById: host.id });
    const last = (await readEvents(room.id)).at(-1);
    expect(last).toMatchObject({
      type: 'MEMBER_REMOVED',
      participantId: bobJoined.participant.id,
      payload: { removedById: host.id },
    });

    const read = await http(app())
      .get(`/v1/rooms/${room.id}`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(read.body)).toBe('REMOVED_FROM_ROOM');
    const rejoin = await http(app())
      .post(`/v1/rooms/${room.id}/rejoin`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(rejoin.body)).toBe('REMOVED_FROM_ROOM');
    const byCode = await joinWithCode(app(), bob, room.code).expect(403);
    expect(errorCode(byCode.body)).toBe('REMOVED_FROM_ROOM');
  });

  it('is reserved to the host', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room, participant: host } = await hostOf(alice);
    await joinWithCode(app(), bob, room.code).expect(201);

    const response = await http(app())
      .post(`/v1/rooms/${room.id}/members/${host.id}/remove`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(response.body)).toBe('FORBIDDEN');
  });

  it('refuses to remove the bot, the host himself and a participant of another room', async () => {
    const alice = await guest(app(), 'Alice');
    const mallory = await guest(app(), 'Mallory');
    const { room, participant: host } = await hostOf(alice);
    const other = await hostOf(mallory);
    const bot = await testApp.prisma.roomParticipant.create({
      data: {
        roomId: room.id,
        userId: null,
        kind: 'BOT',
        joinMethod: 'BOT',
        displayName: 'Bot Irodori',
        colorSlot: 5,
      },
    });

    const remove = (target: string) =>
      http(app())
        .post(`/v1/rooms/${room.id}/members/${target}/remove`)
        .set(as(alice));
    expect(errorCode((await remove(bot.id).expect(403)).body)).toBe(
      'FORBIDDEN',
    );
    expect(errorCode((await remove(host.id).expect(403)).body)).toBe(
      'FORBIDDEN',
    );
    expect(
      errorCode((await remove(other.participant.id).expect(404)).body),
    ).toBe('NOT_FOUND');
    expect(errorCode((await remove(randomUUID()).expect(404)).body)).toBe(
      'NOT_FOUND',
    );
  });
});

// ---------------------------------------------------------------------------
//  Ending
// ---------------------------------------------------------------------------

describe('POST /v1/rooms/:id/end', () => {
  it('closes the live state and the row, and sets the retention of the journal', async () => {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await hostOf(alice);

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const row = await testApp.prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(row.status).toBe('ENDED');
    expect(row.closedAt).not.toBeNull();
    const retentionDays =
      ((row.journalExpiresAt?.getTime() ?? 0) -
        (row.closedAt?.getTime() ?? 0)) /
      86_400_000;
    expect(retentionDays).toBe(30);

    expect((await engine.snapshot(room.id)).status).toBe('ENDED');
    const last = await testApp.prisma.roomEvent.findFirst({
      where: { roomId: room.id },
      orderBy: { seq: 'desc' },
    });
    expect(last).toMatchObject({
      type: 'ROOM_ENDED',
      participantId: participant.id,
      payload: { correctCells: 0, paintableCells: 52 },
    });
    await expect(
      engine.paint(room.id, participant.id, {
        opId: randomUUID(),
        actionId: randomUUID(),
        cells: [[2, 1]],
      }),
    ).rejects.toMatchObject({ code: 'ROOM_CLOSED' });

    const seen = roomSchema.parse(
      (await http(app()).get(`/v1/rooms/${room.id}`).set(as(alice)).expect(200))
        .body,
    );
    expect(seen.status).toBe('ENDED');
    expect(seen.closedAt).not.toBeNull();
  });

  it('answers ROOM_CLOSED the second time, and FORBIDDEN to a player', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { room } = await hostOf(alice);
    await joinWithCode(app(), bob, room.code).expect(201);

    const forbidden = await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(forbidden.body)).toBe('FORBIDDEN');

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    const again = await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(409);
    expect(errorCode(again.body)).toBe('ROOM_CLOSED');
  });
});

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { eventDtoSchema } from '../../src/protocol/realtime.schemas.js';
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
  type TestUser,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

const pageSchema = z.strictObject({
  events: z.array(eventDtoSchema),
  nextSeq: z.number().int().nullable(),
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
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = await puzzleIdOf(testApp.prisma);
});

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

/** Journal: 1 and 2 joins, 3 to 5 paintings, 6 an undo, 7 the end. */
async function endedRoom() {
  const alice = await guest(app(), 'Alice');
  const bob = await account(app(), 'bob@example.com', 'Bob');
  const { room, participant } = await createRoom(app(), alice, puzzleId);
  const joined = joinedSchema.parse(
    (await joinWithCode(app(), bob, room.code).expect(201)).body,
  );
  await paint(room.id, participant.id, [
    [2, 1],
    [3, 1],
  ]);
  await paint(room.id, joined.participant.id, [[3, 2]]);
  await paint(room.id, joined.participant.id, [[4, 1]]);
  await engine.undo(room.id, participant.id, { opId: randomUUID() });
  await http(app()).post(`/v1/rooms/${room.id}/end`).set(as(alice)).expect(204);
  return { alice, bob, room };
}

const read = (roomId: string, user: TestUser, query = '') =>
  http(app()).get(`/v1/rooms/${roomId}/timelapse${query}`).set(as(user));

describe('GET /v1/rooms/:id/timelapse', () => {
  it('gives the drawing events only, without prev, page by page', async () => {
    const { bob, room } = await endedRoom();

    const first = pageSchema.parse(
      (await read(room.id, bob, '?limit=2').expect(200)).body,
    );
    expect(first.events.map((event) => event.seq)).toEqual([3, 4]);
    expect(first.events.map((event) => event.type)).toEqual([
      'cells.painted',
      'cells.painted',
    ]);
    expect(first.nextSeq).toBe(4);
    for (const event of first.events) {
      expect(event.payload).not.toHaveProperty('prev');
    }

    const second = pageSchema.parse(
      (await read(room.id, bob, '?afterSeq=4&limit=2').expect(200)).body,
    );
    expect(second.events.map((event) => event.seq)).toEqual([5, 6]);
    expect(second.events.map((event) => event.type)).toEqual([
      'cells.painted',
      'action.undone',
    ]);
    expect(second.nextSeq).toBeNull();
  });

  it('gives everything by default', async () => {
    const { bob, room } = await endedRoom();
    const all = pageSchema.parse((await read(room.id, bob).expect(200)).body);
    expect(all.events.map((event) => event.seq)).toEqual([3, 4, 5, 6]);
    expect(all.nextSeq).toBeNull();
  });

  it('answers ROOM_NOT_CLOSED while the room is played', async () => {
    const alice = await guest(app(), 'Alice');
    const { room } = await createRoom(app(), alice, puzzleId);
    expect(errorCode((await read(room.id, alice).expect(409)).body)).toBe(
      'ROOM_NOT_CLOSED',
    );
  });

  it('answers JOURNAL_PURGED once the journal was deleted', async () => {
    const { alice, room } = await endedRoom();
    await testApp.prisma.room.update({
      where: { id: room.id },
      data: { journalPurgedAt: new Date() },
    });
    expect(errorCode((await read(room.id, alice).expect(410)).body)).toBe(
      'JOURNAL_PURGED',
    );
  });

  it('refuses a stranger and an invalid query', async () => {
    const { alice, room } = await endedRoom();
    const mallory = await guest(app(), 'Mallory');
    expect(errorCode((await read(room.id, mallory).expect(403)).body)).toBe(
      'NOT_A_MEMBER',
    );
    for (const query of ['?limit=0', '?limit=2001', '?afterSeq=abc', '?x=1']) {
      expect(
        errorCode((await read(room.id, alice, query).expect(400)).body),
      ).toBe('VALIDATION_FAILED');
    }
  });
});

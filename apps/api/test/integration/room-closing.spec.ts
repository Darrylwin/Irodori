import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { decodeGrid } from '../../src/common/grid-codec.js';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { JournalFlusher } from '../../src/modules/journal/journal-flusher.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { RoomLifecycleService } from '../../src/modules/rooms/room-lifecycle.service.js';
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

const statsSchema = z.strictObject({
  participantId: z.string(),
  displayName: z.string(),
  kind: z.enum(['HUMAN', 'BOT']),
  colorSlot: z.number().int(),
  cellsPainted: z.number().int(),
  cellsCorrect: z.number().int(),
  actions: z.number().int(),
  undos: z.number().int(),
});
const resultSchema = z.strictObject({
  room: roomSchema,
  grid: z.string(),
  correctCells: z.number().int(),
  paintableCells: z.number().int(),
  stats: z.array(statsSchema).nullable(),
  journalAvailable: z.boolean(),
});

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let puzzleId = '';

const app = () => testApp.app;
const as = (user: TestUser) => ({ Authorization: bearer(user) });
const flusher = () => testApp.app.get(JournalFlusher);
const lifecycle = () => testApp.app.get(RoomLifecycleService);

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

const roomRow = (roomId: string) =>
  testApp.prisma.room.findUniqueOrThrow({ where: { id: roomId } });

const finalSnapshots = (roomId: string) =>
  testApp.prisma.roomSnapshot.findMany({
    where: { roomId, reason: 'FINAL' },
  });

const hasLeftActiveSet = async (roomId: string) =>
  (await testApp.redis.sismember('rooms:active', roomId)) === 0;

/**
 * Disk puzzle: cells 2 to 5 expect color 1. Journal: 1 and 2 joins, 3 Alice
 * paints cells 2 and 3 (right), 4 Bob overwrites cell 3 (wrong), 5 Bob paints
 * cell 4 (right), 6 Alice undoes: only cell 2 is hers still.
 * Final grid: cell 2 empty, cell 3 holds 2, cell 4 holds 1.
 */
async function playedRoom() {
  const alice = await guest(app(), 'Alice');
  const bob = await account(app(), 'bob@example.com', 'Bob');
  const { room, participant } = await createRoom(app(), alice, puzzleId);
  const joined = joinedSchema.parse(
    (await joinWithCode(app(), bob, room.code).expect(201)).body,
  );
  const aliceId = participant.id;
  const bobId = joined.participant.id;
  await paint(room.id, aliceId, [
    [2, 1],
    [3, 1],
  ]);
  await paint(room.id, bobId, [[3, 2]]);
  await paint(room.id, bobId, [[4, 1]]);
  await engine.undo(room.id, aliceId, { opId: randomUUID() });
  return { alice, bob, room, aliceId, bobId };
}

const expectedGrid = Array.from({ length: 64 }, (_, i) =>
  i === 3 ? '2' : i === 4 ? '1' : '0',
).join('');

describe('closing a room', () => {
  it('persists the status, the journal, the FINAL snapshot and the summary of each player', async () => {
    const { alice, room, aliceId, bobId } = await playedRoom();

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const row = await roomRow(room.id);
    expect(row).toMatchObject({
      status: 'ENDED',
      persistedSeq: 7,
      correctCells: 1,
    });
    const closing = await testApp.prisma.roomEvent.findUniqueOrThrow({
      where: { roomId_seq: { roomId: room.id, seq: 7 } },
    });
    expect(closing.type).toBe('ROOM_ENDED');
    expect(row.closedAt?.getTime()).toBe(closing.occurredAt.getTime());
    expect(
      (row.journalExpiresAt?.getTime() ?? 0) - (row.closedAt?.getTime() ?? 0),
    ).toBe(30 * 86_400_000);

    const snapshots = await finalSnapshots(room.id);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      seq: 7,
      epoch: 0,
      grid: expectedGrid,
      correctCells: 1,
    });

    const stats = async (id: string) =>
      (
        await testApp.prisma.roomParticipant.findUniqueOrThrow({
          where: { id },
        })
      ).stats;
    expect(await stats(aliceId)).toEqual({
      cellsPainted: 2,
      cellsCorrect: 0,
      actions: 1,
      undos: 1,
    });
    expect(await stats(bobId)).toEqual({
      cellsPainted: 2,
      cellsCorrect: 1,
      actions: 2,
      undos: 0,
    });
  });

  it('lets the live state expire and leaves the active set', async () => {
    const { alice, room } = await playedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    expect(await hasLeftActiveSet(room.id)).toBe(true);
    const keys = roomKeys(room.id);
    for (const key of [keys.meta, keys.grid, keys.cellSeq]) {
      const ttl = await testApp.redis.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3_600);
    }
    const participantKeys = await testApp.redis.keys(
      keys.participantPatterns()[0] ?? '',
    );
    for (const key of participantKeys) {
      expect(await testApp.redis.ttl(key)).toBeLessThanOrEqual(3_600);
    }
  });

  it('closes a room as COMPLETED without author, with every cell right', async () => {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await createRoom(app(), alice, puzzleId);
    const puzzle = await testApp.prisma.puzzle.findUniqueOrThrow({
      where: { id: puzzleId },
    });
    const cells = Array.from(decodeGrid(puzzle.targetGrid)).flatMap(
      (color, index): [number, number][] =>
        color === 0 ? [] : [[index, color]],
    );
    await paint(room.id, participant.id, cells);

    await lifecycle().close(room.id, 'COMPLETED', null);

    const row = await roomRow(room.id);
    expect(row).toMatchObject({ status: 'COMPLETED', correctCells: 52 });
    const closing = await testApp.prisma.roomEvent.findUniqueOrThrow({
      where: { roomId_seq: { roomId: room.id, seq: row.persistedSeq } },
    });
    expect(closing).toMatchObject({
      type: 'ROOM_COMPLETED',
      participantId: null,
    });
    const stats = (
      await testApp.prisma.roomParticipant.findUniqueOrThrow({
        where: { id: participant.id },
      })
    ).stats;
    expect(stats).toMatchObject({ cellsPainted: 52, cellsCorrect: 52 });
  });

  it('rebuilds a room that Redis lost before closing it', async () => {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await createRoom(app(), alice, puzzleId);
    await paint(room.id, participant.id, [[2, 1]]);
    await flusher().drainRoom(room.id);
    await testApp.redis.flushdb();

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const row = await roomRow(room.id);
    expect(row).toMatchObject({ status: 'ENDED', persistedSeq: 3, epoch: 1 });
    const [snapshot] = await finalSnapshots(room.id);
    expect(snapshot).toMatchObject({ seq: 3, epoch: 1 });
    expect(snapshot?.grid.charAt(2)).toBe('1');
  });

  it('answers ROOM_CLOSED to a second end and keeps a single FINAL snapshot', async () => {
    const { alice, room } = await playedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const again = await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(409);
    expect(errorCode(again.body)).toBe('ROOM_CLOSED');
    expect(await finalSnapshots(room.id)).toHaveLength(1);
  });
});

describe('an interrupted closing', () => {
  async function interruptedRoom() {
    const alice = await guest(app(), 'Alice');
    const { room, participant } = await createRoom(app(), alice, puzzleId);
    await paint(room.id, participant.id, [[2, 1]]);
    // The closing event reaches Redis, then the process stops.
    await engine.append(
      room.id,
      'ROOM_ENDED',
      participant.id,
      {},
      {
        newStatus: 'ENDED',
      },
    );
    expect((await roomRow(room.id)).status).toBe('ACTIVE');
    return { alice, room };
  }

  it('is finished at startup, and leaves the active rooms alone', async () => {
    const { room } = await interruptedRoom();
    const alice = await guest(app(), 'Carol');
    const playing = await createRoom(app(), alice, puzzleId);

    await lifecycle().resumeInterrupted();

    const row = await roomRow(room.id);
    expect(row.status).toBe('ENDED');
    expect(row.persistedSeq).toBe(3);
    expect(await finalSnapshots(room.id)).toHaveLength(1);
    expect(await hasLeftActiveSet(room.id)).toBe(true);

    expect((await roomRow(playing.room.id)).status).toBe('ACTIVE');
    expect(await hasLeftActiveSet(playing.room.id)).toBe(false);
  });

  it('is finished by a new end, which still answers ROOM_CLOSED', async () => {
    const { alice, room } = await interruptedRoom();

    const response = await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(409);

    expect(errorCode(response.body)).toBe('ROOM_CLOSED');
    expect((await roomRow(room.id)).status).toBe('ENDED');
    expect(await finalSnapshots(room.id)).toHaveLength(1);
  });
});

describe('GET /v1/rooms/:id/result', () => {
  it('gives the final grid and the summary of every player to a member', async () => {
    const { alice, bob, room, aliceId, bobId } = await playedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const result = resultSchema.parse(
      (
        await http(app())
          .get(`/v1/rooms/${room.id}/result`)
          .set(as(bob))
          .expect(200)
      ).body,
    );

    expect(result).toMatchObject({
      grid: expectedGrid,
      correctCells: 1,
      paintableCells: 52,
      journalAvailable: true,
    });
    expect(result.room.status).toBe('ENDED');
    expect(result.stats).toEqual([
      expect.objectContaining({
        participantId: aliceId,
        displayName: 'Alice',
        cellsPainted: 2,
        cellsCorrect: 0,
        actions: 1,
        undos: 1,
      }),
      expect.objectContaining({
        participantId: bobId,
        displayName: 'Bob',
        cellsPainted: 2,
        cellsCorrect: 1,
        actions: 2,
        undos: 0,
      }),
    ]);
  });

  it('says that the journal is gone once it was purged', async () => {
    const { alice, room } = await playedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    await testApp.prisma.room.update({
      where: { id: room.id },
      data: { journalPurgedAt: new Date() },
    });

    const result = resultSchema.parse(
      (
        await http(app())
          .get(`/v1/rooms/${room.id}/result`)
          .set(as(alice))
          .expect(200)
      ).body,
    );
    expect(result.journalAvailable).toBe(false);
  });

  it('is open to a member who left before the end, and refused to a removed one and to a stranger', async () => {
    const alice = await guest(app(), 'Alice');
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const carol = await account(app(), 'carol@example.com', 'Carol');
    const mallory = await guest(app(), 'Mallory');
    const { room } = await createRoom(app(), alice, puzzleId);
    await joinWithCode(app(), bob, room.code).expect(201);
    const carolJoined = joinedSchema.parse(
      (await joinWithCode(app(), carol, room.code).expect(201)).body,
    );
    await http(app())
      .post(`/v1/rooms/${room.id}/leave`)
      .set(as(bob))
      .expect(204);
    await http(app())
      .post(`/v1/rooms/${room.id}/members/${carolJoined.participant.id}/remove`)
      .set(as(alice))
      .expect(204);
    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);

    const read = (user: TestUser) =>
      http(app()).get(`/v1/rooms/${room.id}/result`).set(as(user));
    await read(bob).expect(200);
    expect(errorCode((await read(carol).expect(403)).body)).toBe(
      'REMOVED_FROM_ROOM',
    );
    expect(errorCode((await read(mallory).expect(403)).body)).toBe(
      'NOT_A_MEMBER',
    );
  });

  it('answers ROOM_NOT_CLOSED while the room is played', async () => {
    const alice = await guest(app(), 'Alice');
    const { room } = await createRoom(app(), alice, puzzleId);
    const response = await http(app())
      .get(`/v1/rooms/${room.id}/result`)
      .set(as(alice))
      .expect(409);
    expect(errorCode(response.body)).toBe('ROOM_NOT_CLOSED');
  });
});

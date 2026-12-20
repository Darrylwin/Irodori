import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { decodeGrid } from '../../src/common/grid-codec.js';
import { BotService } from '../../src/modules/bot/bot.service.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { RoomSweepService } from '../../src/modules/jobs/room-sweep.service.js';
import { PresenceService } from '../../src/modules/presence/presence.service.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  account,
  createRoom,
  guest,
  joinedSchema,
  joinWithCode,
  puzzleIdOf,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;
let bot: BotService;
let sweep: RoomSweepService;
let presence: PresenceService;
let puzzleId = '';

const app = () => testApp.app;

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
  bot = testApp.app.get(BotService);
  sweep = testApp.app.get(RoomSweepService);
  presence = testApp.app.get(PresenceService);
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  // Forgets the runs of the previous test, as a restart of the process does.
  await bot.stop();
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

async function twoPlayers() {
  const alice = await guest(app(), 'Alice');
  const bob = await account(app(), 'bob@example.com', 'Bob');
  const created = await createRoom(app(), alice, puzzleId);
  const joined = joinedSchema.parse(
    (await joinWithCode(app(), bob, created.room.code).expect(201)).body,
  );
  return {
    room: created.room,
    aliceId: created.participant.id,
    bobId: joined.participant.id,
  };
}

/** Alice is connected, Bob painted the cell 10 then left: the bot replaces him after 31 seconds. */
async function roomWithBot() {
  const players = await twoPlayers();
  await presence.connect(players.room.id, players.aliceId);
  await paint(players.room.id, players.bobId, [[10, 2]]);
  const start = Date.now();
  await sweep.sweep(start);
  await sweep.sweep(start + 31_000);
  return { ...players, start };
}

const botRow = (roomId: string) =>
  testApp.prisma.roomParticipant.findFirstOrThrow({
    where: { roomId, kind: 'BOT' },
  });

describe('the bot', () => {
  it('replaces a player who has been absent for 30 seconds and announces itself', async () => {
    const { room, bobId } = await roomWithBot();

    expect(bot.isRunning(room.id)).toBe(true);
    expect(await botRow(room.id)).toMatchObject({
      displayName: 'Bot Irodori',
      status: 'ACTIVE',
      role: 'PLAYER',
      joinMethod: 'BOT',
      userId: null,
    });
    const events = await engine.eventsSince(room.id, 0, 1_000);
    expect(
      events.filter((event) => event.type === 'member.joined'),
    ).toHaveLength(3);
    expect(
      events.find((event) => event.type === 'bot.activated')?.payload,
    ).toEqual({
      replacesParticipantId: bobId,
      zone: { cx: 2, cy: 1, radius: 8 },
    });
  });

  it('does not start before the grace, nor when nobody is connected', async () => {
    const { room, aliceId } = await twoPlayers();
    const start = Date.now();
    await sweep.sweep(start);
    await sweep.sweep(start + 31_000);
    expect(bot.isRunning(room.id)).toBe(false);

    await presence.connect(room.id, aliceId);
    await sweep.sweep(start + 10_000);
    expect(bot.isRunning(room.id)).toBe(false);
  });

  it('paints the nearest wrong region with its own identity', async () => {
    const { room, start } = await roomWithBot();

    await bot.tick(start + 40_000);

    const snapshot = await engine.snapshot(room.id);
    expect(snapshot.grid.slice(2, 6)).toBe('1111');
    const painted = (await engine.eventsSince(room.id, 0, 1_000))
      .filter((event) => event.type === 'cells.painted')
      .at(-1);
    expect(painted?.participantId).toBe((await botRow(room.id)).id);
  });

  it('hands the work back when the player returns', async () => {
    const { room, bobId, start } = await roomWithBot();
    await presence.connect(room.id, bobId);

    await bot.tick(start + 40_000);

    expect(bot.isRunning(room.id)).toBe(false);
    expect(await botRow(room.id)).toMatchObject({ status: 'LEFT' });
    const events = await engine.eventsSince(room.id, 0, 1_000);
    expect(
      events.find((event) => event.type === 'bot.deactivated')?.payload,
    ).toEqual({ reason: 'PLAYER_RETURNED' });
    expect((await engine.snapshot(room.id)).grid.slice(2, 6)).toBe('0000');
  });

  it('takes a seat again, with the same row, when a player is absent again', async () => {
    const { room, bobId, start } = await roomWithBot();
    const first = await botRow(room.id);
    await presence.connect(room.id, bobId);
    await bot.tick(start + 40_000);
    expect(bot.isRunning(room.id)).toBe(false);

    await testApp.redis.zrem(`room:{${room.id}}:presence`, bobId);
    const later = Date.now();
    await sweep.sweep(later);
    await sweep.sweep(later + 31_000);

    expect(bot.isRunning(room.id)).toBe(true);
    const again = await botRow(room.id);
    expect(again.id).toBe(first.id);
    expect(again.status).toBe('ACTIVE');
    expect(
      await testApp.prisma.roomParticipant.count({
        where: { roomId: room.id, kind: 'BOT' },
      }),
    ).toBe(1);
  });

  it('closes the room when its work completes the picture', async () => {
    const { room, aliceId } = await twoPlayers();
    const puzzle = await testApp.prisma.puzzle.findUniqueOrThrow({
      where: { id: puzzleId },
    });
    // Everything but the four cells 2 to 5 of the first row.
    const rest = Array.from(decodeGrid(puzzle.targetGrid)).flatMap(
      (color, index): [number, number][] =>
        color === 0 || (index >= 2 && index <= 5) ? [] : [[index, color]],
    );
    await paint(room.id, aliceId, rest);
    await presence.connect(room.id, aliceId);
    const start = Date.now();
    await sweep.sweep(start);
    await sweep.sweep(start + 31_000);
    expect(bot.isRunning(room.id)).toBe(true);

    await bot.tick(start + 40_000);

    expect(bot.isRunning(room.id)).toBe(false);
    const row = await testApp.prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(row).toMatchObject({ status: 'COMPLETED', correctCells: 52 });
  });

  it('is taken over again after a restart, and let go when nobody is absent any more', async () => {
    const { room, bobId, start } = await roomWithBot();
    // A new process: the runs are gone, the bot is still seated.
    await bot.stop();
    expect(bot.isRunning(room.id)).toBe(false);

    await sweep.sweep(start + 32_000);
    expect(bot.isRunning(room.id)).toBe(true);
    expect((await botRow(room.id)).status).toBe('ACTIVE');

    await bot.stop();
    await presence.connect(room.id, bobId);
    await sweep.sweep(start + 33_000);
    expect(bot.isRunning(room.id)).toBe(false);
    expect((await botRow(room.id)).status).toBe('LEFT');
  });
});

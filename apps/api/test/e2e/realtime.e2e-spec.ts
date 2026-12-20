import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { decodeGrid } from '../../src/common/grid-codec.js';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { JournalFlusher } from '../../src/modules/journal/journal-flusher.js';
import { PresenceService } from '../../src/modules/presence/presence.service.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import {
  errorAckSchema,
  undoAckSchema,
} from '../../src/protocol/realtime.schemas.js';
import {
  startTestDatabase,
  type TestDatabase,
} from '../integration/helpers/postgres.js';
import {
  account,
  bearer,
  guest,
  http,
  type TestUser,
} from '../integration/helpers/rooms-api.js';
import {
  connectClient,
  openRoom,
  startRealtimeApp,
  type RealtimeApp,
  type TestClient,
} from './helpers/realtime.js';

// The membership check of the gateway runs at every presence refresh.
process.env['PRESENCE_REFRESH_MS'] = '500';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let realtime: RealtimeApp;
let puzzleId = '';
let paintable: { index: number; color: number }[] = [];
const clients: TestClient[] = [];

const app = () => realtime.testApp.app;
const redis = () => realtime.testApp.redis;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const sorted = (ids: readonly string[]) =>
  Array.from(ids).sort((a, b) => a.localeCompare(b));

function cell(n: number): { index: number; color: number } {
  const found = paintable[n];
  if (found === undefined) throw new Error(`No paintable cell ${n}`);
  return found;
}

const paintOf = (n: number): [number, number][] => [
  [cell(n).index, cell(n).color],
];

async function connect(user: TestUser): Promise<TestClient> {
  const client = await connectClient(realtime.port, user.token);
  clients.push(client);
  return client;
}

beforeAll(async () => {
  db = await startTestDatabase();
  realtime = await startRealtimeApp(db.url);
});

afterAll(async () => {
  await realtime.testApp.close();
  await db.stop();
});

beforeEach(async () => {
  const { prisma } = realtime.testApp;
  await prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await redis().flushdb();
  await seedPuzzles(prisma, await loadPuzzles(CONTENT_DIR));
  const puzzle = await prisma.puzzle.findFirstOrThrow({
    where: { slug: 'disque-test' },
    select: { id: true, targetGrid: true },
  });
  puzzleId = puzzle.id;
  paintable = Array.from(decodeGrid(puzzle.targetGrid)).flatMap(
    (color, index) => (color === 0 ? [] : [{ index, color }]),
  );
});

afterEach(() => {
  for (const client of clients.splice(0)) client.close();
});

// ---------------------------------------------------------------------------
//  Handshake and join
// ---------------------------------------------------------------------------

describe('handshake', () => {
  it('refuses a connection without a valid token', async () => {
    await expect(connectClient(realtime.port, 'garbage')).rejects.toThrow(
      'UNAUTHENTICATED',
    );
    await expect(connectClient(realtime.port, undefined)).rejects.toThrow(
      'UNAUTHENTICATED',
    );
  });

  it('refuses the token of a session that was revoked', async () => {
    const alice = await guest(app(), 'Alice');
    // The registration replaces the guest session: its access token is denied.
    await http(app())
      .post('/v1/auth/register')
      .set('Authorization', bearer(alice))
      .send({ email: 'alice@example.com', password: 'correct horse battery' })
      .expect(201);
    await expect(connectClient(realtime.port, alice.token)).rejects.toThrow(
      'UNAUTHENTICATED',
    );
  });
});

describe('room.join', () => {
  it('refuses every command before the join', async () => {
    const { host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    const commands: [string, unknown][] = [
      [
        'cells.paint',
        { v: 1, opId: randomUUID(), actionId: randomUUID(), cells: [[2, 1]] },
      ],
      ['action.undo', { v: 1, opId: randomUUID() }],
      ['room.leave', { v: 1 }],
    ];
    for (const [event, payload] of commands) {
      const ack = errorAckSchema.parse(await client.call(event, payload));
      expect(ack.code).toBe('NOT_JOINED');
    }
  });

  it('sends the grid, the room and who is present on a first join', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);

    const ack = await client.joinOk(roomId);

    expect(ack).toMatchObject({
      participantId: host.participantId,
      epoch: 0,
      seq: 1,
      mode: 'full',
    });
    expect(ack.grid).toBe('0'.repeat(64));
    expect(ack.events).toBeUndefined();
    expect(ack.room.id).toBe(roomId);
    expect(ack.room.hostParticipantId).toBe(host.participantId);
    expect(ack.present).toEqual([host.participantId]);
  });

  it('refuses a stranger, a member who left and a closed room', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const mallory = await guest(app(), 'Mallory');

    const stranger = await (await connect(mallory)).join(roomId);
    expect(stranger).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
    const unknown = await (await connect(mallory)).join(randomUUID());
    expect(unknown).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });

    await http(app())
      .post(`/v1/rooms/${roomId}/leave`)
      .set('Authorization', bearer(bob.user))
      .expect(204);
    const left = await (await connect(bob.user)).join(roomId);
    expect(left).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });

    await http(app())
      .post(`/v1/rooms/${roomId}/end`)
      .set('Authorization', bearer(host.user))
      .expect(204);
    const closed = await (await connect(host.user)).join(roomId);
    expect(closed).toMatchObject({ ok: false, code: 'ROOM_CLOSED' });
  });

  it('sends the full state when the epoch or the seq does not match, and accepts a second join on the same socket', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);

    const wrongEpoch = await client.joinOk(roomId, { lastSeq: 1, epoch: 5 });
    expect(wrongEpoch.mode).toBe('full');
    expect(wrongEpoch.grid).toHaveLength(64);

    const ahead = await client.joinOk(roomId, { lastSeq: 999, epoch: 0 });
    expect(ahead.mode).toBe('full');

    const noEpoch = await client.joinOk(roomId, { lastSeq: 1 });
    expect(noEpoch.mode).toBe('full');
  });

  it('resumes with the missed events only (delta)', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const first = await connect(host.user);
    await first.joinOk(roomId);
    const second = await connect(bob.user);
    await second.joinOk(roomId);

    const painted = await first.paintOk(paintOf(0));
    expect(painted.seq).toBe(3);
    first.close();
    await vi.waitFor(() => {
      expect(first.disconnectReason).not.toBeNull();
    });
    for (const n of [1, 2, 3]) await second.paintOk(paintOf(n));

    const again = await connect(host.user);
    const ack = await again.joinOk(roomId, { lastSeq: 3, epoch: 0 });

    expect(ack.mode).toBe('delta');
    expect(ack.grid).toBeUndefined();
    expect(ack.events?.map((event) => event.seq)).toEqual([4, 5, 6]);
    expect(ack.seq).toBe(6);
  });

  it('rebuilds the live state of a room that Redis lost, with a new epoch', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    await client.joinOk(roomId);
    await client.paintOk(paintOf(0));
    await client.paintOk(paintOf(1));
    await app().get(JournalFlusher).drainRoom(roomId);
    client.close();
    await redis().flushdb();

    const again = await connect(host.user);
    const ack = await again.joinOk(roomId);

    expect(ack).toMatchObject({ mode: 'full', epoch: 1, seq: 3 });
    expect(ack.grid?.charAt(cell(0).index)).toBe(String(cell(0).color));
    expect(ack.grid?.charAt(cell(1).index)).toBe(String(cell(1).color));
    expect(await app().get(RoomEngine).exists(roomId)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
//  Commands
// ---------------------------------------------------------------------------

describe('commands', () => {
  it('validates every message and answers with a code', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    await client.joinOk(roomId);

    const opId = randomUUID();
    const actionId = randomUUID();
    const base = { v: 1, opId, actionId, cells: [[cell(0).index, 1]] };
    const cases: [string, unknown, string][] = [
      ['cells.paint', { ...base, opId: 'x' }, 'VALIDATION_FAILED'],
      ['cells.paint', { ...base, extra: true }, 'VALIDATION_FAILED'],
      ['cells.paint', { ...base, cells: [] }, 'VALIDATION_FAILED'],
      ['cells.paint', { ...base, v: 2 }, 'UNSUPPORTED_VERSION'],
      ['cells.paint', { ...base, cells: [[0, 1]] }, 'CELL_NOT_PAINTABLE'],
      ['cells.paint', { ...base, cells: [[999, 1]] }, 'VALIDATION_FAILED'],
      ['action.undo', { v: 1, opId }, 'NOTHING_TO_UNDO'],
      ['room.join', { v: 1, roomId: 'nope' }, 'VALIDATION_FAILED'],
    ];
    for (const [event, payload, code] of cases) {
      const ack = errorAckSchema.parse(await client.call(event, payload));
      expect(ack.code).toBe(code);
    }
  });

  it('answers a repeated command with the same seq and broadcasts it once', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const author = await connect(host.user);
    const watcher = await connect(bob.user);
    await author.joinOk(roomId);
    await watcher.joinOk(roomId);

    const ids = { opId: randomUUID(), actionId: randomUUID() };
    const first = await author.paintOk(paintOf(0), ids);
    const second = await author.paintOk(paintOf(0), ids);
    expect(second.seq).toBe(first.seq);

    await sleep(200);
    for (const client of [author, watcher]) {
      expect(
        client.events.filter((event) => event.type === 'cells.painted'),
      ).toHaveLength(1);
    }
  });

  it('echoes the event to its author and undoes a gesture', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    await client.joinOk(roomId);

    const painted = await client.paintOk(paintOf(0));
    const undone = undoAckSchema.parse(
      await client.call('action.undo', { v: 1, opId: randomUUID() }),
    );

    expect(undone).toMatchObject({ ok: true, restored: 1 });
    await vi.waitFor(() => {
      expect(client.events.map((event) => event.type)).toEqual([
        'cells.painted',
        'action.undone',
      ]);
    });
    expect(client.events[0]?.seq).toBe(painted.seq);
    expect(client.events[0]?.payload).not.toHaveProperty('prev');
  });

  it('gives five clients the same events in the same order', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 4);
    const players: TestClient[] = [];
    for (const seat of [host, ...others]) {
      const client = await connect(seat.user);
      await client.joinOk(roomId);
      players.push(client);
    }

    const acks = await Promise.all(
      players.flatMap((client, n) =>
        Array.from({ length: 6 }, (_, k) => client.paintOk(paintOf(n * 6 + k))),
      ),
    );

    // Five members joined (seq 1 to 5): the 30 paints are 6 to 35.
    const expectedSeqs = Array.from({ length: 30 }, (_, n) => n + 6);
    expect(acks.map((ack) => ack.seq ?? 0).sort((a, b) => a - b)).toEqual(
      expectedSeqs,
    );
    await vi.waitFor(() => {
      for (const client of players) expect(client.events).toHaveLength(30);
    });
    const first = players[0];
    if (first === undefined) throw new Error('No client');
    expect(first.events.map((event) => event.seq)).toEqual(expectedSeqs);
    for (const client of players) expect(client.events).toEqual(first.events);

    const snapshot = await app().get(RoomEngine).snapshot(roomId);
    expect(snapshot).toMatchObject({ seq: 35, correctCells: 30 });
  });

  it('closes the room as COMPLETED when the last cell is right', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    await client.joinOk(roomId);

    for (const batch of [paintable.slice(0, 26), paintable.slice(26)]) {
      await client.paintOk(
        batch.map((found): [number, number] => [found.index, found.color]),
      );
    }

    await vi.waitFor(() => {
      expect(client.events.map((event) => event.type)).toContain(
        'room.completed',
      );
    });
    const completed = client.events.find(
      (event) => event.type === 'room.completed',
    );
    expect(completed?.payload).toEqual({
      correctCells: 52,
      paintableCells: 52,
    });
    await vi.waitFor(async () => {
      const row = await realtime.testApp.prisma.room.findUniqueOrThrow({
        where: { id: roomId },
      });
      expect(row.status).toBe('COMPLETED');
    });

    await vi.waitFor(async () => {
      expect(await redis().sismember('rooms:active', roomId)).toBe(0);
    });

    const refused = await client.paint([[cell(0).index, 2]]);
    expect(refused).toMatchObject({ ok: false, code: 'ROOM_CLOSED' });
  });
});

// ---------------------------------------------------------------------------
//  Limits
// ---------------------------------------------------------------------------

describe('rate limits', () => {
  it('refuses the commands beyond the burst, then cuts a client that keeps flooding', async () => {
    const { roomId, host } = await openRoom(app(), puzzleId, 0);
    const client = await connect(host.user);
    await client.joinOk(roomId);

    const acks = await Promise.all(
      Array.from({ length: 70 }, (_, n) =>
        client.paint([[cell(0).index, 1 + (n % 3)]]),
      ),
    );
    expect(acks.filter((ack) => ack.ok).length).toBeGreaterThanOrEqual(60);
    expect(
      acks.filter((ack) => !ack.ok && ack.code === 'RATE_LIMITED').length,
    ).toBeGreaterThanOrEqual(5);

    for (let n = 0; n < 60; n += 1) {
      client.socket.emit('cells.paint', {
        v: 1,
        opId: randomUUID(),
        actionId: randomUUID(),
        cells: [[cell(0).index, 1 + (n % 3)]],
      });
    }
    await vi.waitFor(
      () => {
        expect(client.disconnectReason).toBe('io server disconnect');
      },
      { timeout: 10_000 },
    );
  });
});

// ---------------------------------------------------------------------------
//  Presence, cursors, replacement, removal
// ---------------------------------------------------------------------------

describe('presence', () => {
  it('tells the others who is present, and notes the absence of the last connection', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const presence = app().get(PresenceService);
    const keys = roomKeys(roomId);

    const alice = await connect(host.user);
    const first = await alice.joinOk(roomId);
    expect(first.present).toEqual([host.participantId]);

    const bobClient = await connect(bob.user);
    const second = await bobClient.joinOk(roomId);
    const both = sorted([host.participantId, bob.participantId]);
    expect(sorted(second.present)).toEqual(both);
    await vi.waitFor(() => {
      expect(sorted(alice.presences.at(-1) ?? [])).toEqual(both);
    });
    expect(sorted(await presence.list(roomId))).toEqual(both);

    bobClient.close();
    await vi.waitFor(() => {
      expect(alice.presences.at(-1)).toEqual([host.participantId]);
    });
    expect(await redis().hexists(keys.absent, bob.participantId)).toBe(1);
    expect(await presence.list(roomId)).toEqual([host.participantId]);

    const back = await connect(bob.user);
    await back.joinOk(roomId);
    await vi.waitFor(async () => {
      expect(await redis().hexists(keys.absent, bob.participantId)).toBe(0);
    });
  });

  it('replaces the previous connection of a participant without noting an absence', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    await (await connect(host.user)).joinOk(roomId);

    const old = await connect(bob.user);
    await old.joinOk(roomId);
    const current = await connect(bob.user);
    await current.joinOk(roomId);

    await vi.waitFor(() => {
      expect(old.disconnectReason).toBe('io server disconnect');
    });
    await sleep(100);
    expect(
      await redis().hexists(roomKeys(roomId).absent, bob.participantId),
    ).toBe(0);
    expect(await app().get(PresenceService).list(roomId)).toContain(
      bob.participantId,
    );
  });
});

describe('cursors', () => {
  it('reach the other participants only, and invalid ones are dropped', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const sender = await connect(host.user);
    const watcher = await connect(bob.user);
    await sender.joinOk(roomId);
    await watcher.joinOk(roomId);

    sender.socket.emit('cursor.move', { v: 1, i: 5 });
    await vi.waitFor(() => {
      expect(watcher.cursors).toHaveLength(1);
    });
    await sleep(150);
    // Out of the grid: dropped. Then a valid one.
    sender.socket.emit('cursor.move', { v: 1, i: 999 });
    await sleep(150);
    sender.socket.emit('cursor.move', { v: 1, i: 6 });
    await vi.waitFor(() => {
      expect(watcher.cursors).toHaveLength(2);
    });

    expect(watcher.cursors.map((cursor) => cursor.i)).toEqual([5, 6]);
    expect(watcher.cursors[0]?.participantId).toBe(host.participantId);
    expect(sender.cursors).toHaveLength(0);
  });
});

describe('end of a membership', () => {
  it('delivers member.removed, then cuts the connection, and refuses it afterwards', async () => {
    const { roomId, host, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const hostClient = await connect(host.user);
    const bobClient = await connect(bob.user);
    await hostClient.joinOk(roomId);
    await bobClient.joinOk(roomId);

    await http(app())
      .post(`/v1/rooms/${roomId}/members/${bob.participantId}/remove`)
      .set('Authorization', bearer(host.user))
      .expect(204);

    await vi.waitFor(() => {
      expect(bobClient.events.map((event) => event.type)).toContain(
        'member.removed',
      );
      expect(bobClient.disconnectReason).toBe('io server disconnect');
    });
    await vi.waitFor(() => {
      expect(hostClient.events.map((event) => event.type)).toContain(
        'member.removed',
      );
    });
    const again = await (await connect(bob.user)).join(roomId);
    expect(again).toMatchObject({ ok: false, code: 'REMOVED_FROM_ROOM' });
  });

  it('cuts a connection whose participant is no longer active, at the next refresh', async () => {
    const { roomId, others } = await openRoom(app(), puzzleId, 1);
    const bob = others[0];
    if (bob === undefined) throw new Error('No second player');
    const bobClient = await connect(bob.user);
    await bobClient.joinOk(roomId);

    // No event is appended: only the periodic check can notice.
    await realtime.testApp.prisma.roomParticipant.update({
      where: { id: bob.participantId },
      data: { status: 'LEFT', leftAt: new Date() },
    });

    await vi.waitFor(
      () => {
        expect(bobClient.disconnectReason).toBe('io server disconnect');
      },
      { timeout: 10_000, interval: 100 },
    );
  });

  it('keeps an account working: it joins with its own token', async () => {
    const dave = await account(app(), 'dave@example.com', 'Dave');
    const { roomId } = await openRoom(app(), puzzleId, 0);
    const refused = await (await connect(dave)).join(roomId);
    expect(refused).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
  });
});

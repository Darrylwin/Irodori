import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { loadScript } from './helpers/load-script.js';

const ROOM = 'r1';
const OP_TTL_S = 120;
const key = (suffix: string) => `room:{${ROOM}}:${suffix}`;

interface Rejected {
  ok: false;
  code: string;
}
interface Succeeded {
  ok: true;
  seq: number | null;
  duplicate?: true;
  restored?: number;
  correct?: number;
}
type ScriptResult = Rejected | Succeeded;

// Dedicated logical database so flushdb never touches development data.
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  db: 15,
});
const paintScript = loadScript('paint');
const undoScript = loadScript('undo');

function parse(raw: unknown): ScriptResult {
  // The cast is the boundary with the script: its output shape is what these tests verify.
  return JSON.parse(String(raw)) as ScriptResult;
}

async function paint(
  pid: string,
  actionId: string,
  cells: [number, number][],
  opId: string = randomUUID(),
): Promise<ScriptResult> {
  return parse(
    await redis.eval(
      paintScript,
      9,
      key('meta'),
      key('grid'),
      key('target'),
      key('cellseq'),
      key('events'),
      key(`acts:${pid}`),
      key(`act:${pid}:${actionId}`),
      key(`last:${pid}`),
      key(`op:${pid}:${opId}`),
      pid,
      actionId,
      Date.now(),
      JSON.stringify(cells),
      20,
      86400,
      OP_TTL_S,
    ),
  );
}

async function undo(
  pid: string,
  opId: string = randomUUID(),
): Promise<ScriptResult> {
  return parse(
    await redis.eval(
      undoScript,
      7,
      key('meta'),
      key('grid'),
      key('target'),
      key('cellseq'),
      key('events'),
      key(`acts:${pid}`),
      key(`op:${pid}:${opId}`),
      pid,
      Date.now(),
      `room:{${ROOM}}:act:${pid}:`,
      OP_TTL_S,
    ),
  );
}

const cellAt = async (i: number) => (await redis.get(key('grid')))?.charAt(i);

beforeEach(async () => {
  await redis.flushdb();
  await redis.hset(key('meta'), {
    seq: 0,
    epoch: 0,
    status: 'ACTIVE',
    width: 8,
    height: 8,
    colorCount: 3,
    paintable: 63,
    correct: 0,
  });
  await redis.set(key('grid'), '0'.repeat(64));
  // Cell 0 is not paintable (target 0), every other cell expects color 1.
  await redis.set(key('target'), '0' + '1'.repeat(63));
});

afterAll(async () => {
  await redis.quit();
});

describe('paint.lua', () => {
  it('rejects the whole batch when one cell is invalid and writes nothing', async () => {
    const result = await paint('p1', 'A', [
      [5, 2],
      [999, 1],
    ]);
    expect(result).toEqual({ ok: false, code: 'VALIDATION_FAILED' });
    expect(await cellAt(5)).toBe('0');
    expect(await redis.hget(key('meta'), 'seq')).toBe('0');
    expect(await redis.xlen(key('events'))).toBe(0);
  });

  it('refuses a non paintable cell', async () => {
    expect(await paint('p1', 'A', [[0, 1]])).toEqual({
      ok: false,
      code: 'CELL_NOT_PAINTABLE',
    });
  });

  it('returns a null seq and appends no event when every cell is a no-op', async () => {
    expect(await paint('p1', 'A', [[5, 0]])).toEqual({ ok: true, seq: null });
    expect(await redis.xlen(key('events'))).toBe(0);
  });
});

describe('paint.lua: command deduplication', () => {
  it('answers a repeated command with the first seq and writes nothing', async () => {
    const opId = randomUUID();
    const first = await paint('p1', 'A', [[5, 2]], opId);
    expect(first).toMatchObject({ ok: true, seq: 1 });

    const second = await paint('p1', 'A', [[5, 2]], opId);
    expect(second).toEqual({ ok: true, duplicate: true, seq: 1 });
    expect(await redis.xlen(key('events'))).toBe(1);
    expect(await redis.hget(key('meta'), 'seq')).toBe('1');
  });

  it('still answers the first seq after other players wrote on the same cell', async () => {
    const opId = randomUUID();
    await paint('p1', 'A', [[5, 2]], opId);
    await paint('p2', 'B', [[5, 3]]);

    expect(await paint('p1', 'A', [[5, 2]], opId)).toEqual({
      ok: true,
      duplicate: true,
      seq: 1,
    });
    expect(await cellAt(5)).toBe('3');
    expect(await redis.xlen(key('events'))).toBe(2);
  });

  it('remembers a command whose cells were all no-ops, with a null seq', async () => {
    const opId = randomUUID();
    expect(await paint('p1', 'A', [[5, 0]], opId)).toEqual({
      ok: true,
      seq: null,
    });
    expect(await paint('p1', 'A', [[5, 0]], opId)).toEqual({
      ok: true,
      duplicate: true,
      seq: null,
    });
  });

  it('does not mix the op ids of two participants', async () => {
    const opId = randomUUID();
    await paint('p1', 'A', [[5, 2]], opId);
    expect(await paint('p2', 'B', [[6, 2]], opId)).toMatchObject({
      ok: true,
      seq: 2,
    });
  });

  it('does not remember a rejected command: the corrected one is executed', async () => {
    const opId = randomUUID();
    expect(await paint('p1', 'A', [[0, 1]], opId)).toEqual({
      ok: false,
      code: 'CELL_NOT_PAINTABLE',
    });
    expect(await redis.exists(key(`op:p1:${opId}`))).toBe(0);

    expect(await paint('p1', 'A', [[5, 1]], opId)).toMatchObject({
      ok: true,
      seq: 1,
    });
  });

  it('does not remember a validation failure either', async () => {
    const opId = randomUUID();
    expect(await paint('p1', 'A', [[999, 1]], opId)).toEqual({
      ok: false,
      code: 'VALIDATION_FAILED',
    });
    expect(await redis.exists(key(`op:p1:${opId}`))).toBe(0);
    expect(await paint('p1', 'A', [[5, 1]], opId)).toMatchObject({
      ok: true,
      seq: 1,
    });
  });

  it('does not remember a command refused because the room is closed', async () => {
    await redis.hset(key('meta'), 'status', 'ENDED');
    const opId = randomUUID();
    expect(await paint('p1', 'A', [[5, 1]], opId)).toEqual({
      ok: false,
      code: 'ROOM_CLOSED',
    });
    expect(await redis.exists(key(`op:p1:${opId}`))).toBe(0);
  });

  it('gives the op key a lifetime', async () => {
    const opId = randomUUID();
    await paint('p1', 'A', [[5, 1]], opId);
    const ttl = await redis.ttl(key(`op:p1:${opId}`));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(OP_TTL_S);
  });
});

describe('undo.lua', () => {
  it('undoes two overlapping gestures of the same player, one after the other', async () => {
    await paint('p1', 'A', [[5, 2]]);
    await paint('p1', 'B', [[5, 3]]);
    await undo('p1');
    expect(await cellAt(5)).toBe('2');
    await undo('p1');
    expect(await cellAt(5)).toBe('0');
  });

  it('leaves a cell untouched when another player wrote on it after the gesture', async () => {
    await paint('p1', 'A', [[5, 2]]);
    await paint('p2', 'B', [[5, 3]]);
    await undo('p1');
    expect(await cellAt(5)).toBe('3');
  });

  it('keeps the correct counter exact across paint and undo', async () => {
    await paint('p1', 'A', [[5, 1]]);
    expect(await redis.hget(key('meta'), 'correct')).toBe('1');
    await paint('p1', 'B', [[5, 2]]);
    expect(await redis.hget(key('meta'), 'correct')).toBe('0');
    await undo('p1');
    expect(await redis.hget(key('meta'), 'correct')).toBe('1');
  });

  it('answers NOTHING_TO_UNDO when the player has no gesture left', async () => {
    expect(await undo('p1')).toEqual({
      ok: false,
      code: 'NOTHING_TO_UNDO',
    });
  });

  it('reports how many cells were really restored', async () => {
    await paint('p1', 'A', [
      [5, 2],
      [6, 2],
      [7, 2],
    ]);
    await paint('p2', 'B', [[6, 3]]);
    expect(await undo('p1')).toMatchObject({ ok: true, restored: 2 });
  });

  it('keeps an older gesture undoable when a later gesture ended on the value it started from', async () => {
    await paint('p1', 'A', [[5, 2]]);
    await paint('p1', 'B', [[5, 3]]);
    await paint('p1', 'B', [[5, 2]]);

    // B changed nothing in the end, but it must give the cell back to A.
    expect(await undo('p1')).toMatchObject({ ok: true, restored: 0 });
    expect(await cellAt(5)).toBe('2');
    expect(await undo('p1')).toMatchObject({ ok: true, restored: 1 });
    expect(await cellAt(5)).toBe('0');
  });

  it('remembers only the last 20 gestures of a player', async () => {
    for (let n = 1; n <= 25; n += 1) {
      await paint('p1', `g${n}`, [[n, 1]]);
    }
    for (let n = 0; n < 20; n += 1) {
      expect(await undo('p1')).toMatchObject({ ok: true, restored: 1 });
    }
    expect(await undo('p1')).toEqual({ ok: false, code: 'NOTHING_TO_UNDO' });
    expect(await cellAt(5)).toBe('1');
    expect(await cellAt(6)).toBe('0');
  });
});

describe('undo.lua: command deduplication', () => {
  it('answers a repeated undo with the first result and pops no other gesture', async () => {
    await paint('p1', 'A', [[5, 2]]);
    await paint('p1', 'B', [[6, 2]]);

    const opId = randomUUID();
    const first = await undo('p1', opId);
    expect(first).toMatchObject({ ok: true, seq: 3, restored: 1 });

    const second = await undo('p1', opId);
    expect(second).toEqual({
      ok: true,
      duplicate: true,
      seq: 3,
      restored: 1,
    });
    expect(await cellAt(6)).toBe('0');
    expect(await cellAt(5)).toBe('2');
    expect(await redis.xlen(key('events'))).toBe(3);
    expect(await redis.llen(key('acts:p1'))).toBe(1);
  });

  it('does not remember NOTHING_TO_UNDO: the same op works once there is a gesture', async () => {
    const opId = randomUUID();
    expect(await undo('p1', opId)).toEqual({
      ok: false,
      code: 'NOTHING_TO_UNDO',
    });
    expect(await redis.exists(key(`op:p1:${opId}`))).toBe(0);

    await paint('p1', 'A', [[5, 2]]);
    expect(await undo('p1', opId)).toMatchObject({ ok: true, restored: 1 });
  });

  it('does not remember a command refused because the room is closed', async () => {
    await paint('p1', 'A', [[5, 2]]);
    await redis.hset(key('meta'), 'status', 'ENDED');
    const opId = randomUUID();
    expect(await undo('p1', opId)).toEqual({ ok: false, code: 'ROOM_CLOSED' });
    expect(await redis.exists(key(`op:p1:${opId}`))).toBe(0);
    expect(await redis.llen(key('acts:p1'))).toBe(1);
  });

  it('gives the op key a lifetime', async () => {
    await paint('p1', 'A', [[5, 2]]);
    const opId = randomUUID();
    await undo('p1', opId);
    const ttl = await redis.ttl(key(`op:p1:${opId}`));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(OP_TTL_S);
  });
});

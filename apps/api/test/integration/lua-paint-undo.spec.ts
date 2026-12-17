import { Redis } from 'ioredis';
import { loadScript } from './helpers/load-script.js';

const ROOM = 'r1';
const key = (suffix: string) => `room:{${ROOM}}:${suffix}`;

type ScriptResult =
  | { ok: true; seq: number | null; correct?: number }
  | { ok: false; code: string };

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
): Promise<ScriptResult> {
  return parse(
    await redis.eval(
      paintScript,
      8,
      key('meta'),
      key('grid'),
      key('target'),
      key('cellseq'),
      key('events'),
      key(`acts:${pid}`),
      key(`act:${pid}:${actionId}`),
      key(`last:${pid}`),
      pid,
      actionId,
      Date.now(),
      JSON.stringify(cells),
      20,
      86400,
    ),
  );
}

async function undo(pid: string): Promise<ScriptResult> {
  return parse(
    await redis.eval(
      undoScript,
      6,
      key('meta'),
      key('grid'),
      key('target'),
      key('cellseq'),
      key('events'),
      key(`acts:${pid}`),
      pid,
      Date.now(),
      `room:{${ROOM}}:act:${pid}:`,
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
});

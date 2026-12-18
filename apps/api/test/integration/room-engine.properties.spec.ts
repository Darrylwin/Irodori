import { randomUUID } from 'node:crypto';
import * as fc from 'fast-check';
import { z } from 'zod';
import { AppError } from '../../src/common/errors.js';
import { decodeGrid, encodeGrid } from '../../src/common/grid-codec.js';
import { cellWriteSchema } from '../../src/common/script-replies.js';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { RoomEngine } from '../../src/modules/engine/room-engine.js';
import { replayGrid } from '../../src/modules/engine/replay.js';
import { parseStreamEntry } from '../../src/modules/engine/stream-entry.js';
import type { StoredEvent } from '../../src/protocol/events.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';

/**
 * Property tests of the engine. The seed and the number of runs are fixed, so
 * a failure is reproducible; override them to explore:
 *   PROP_SEED=123 PROP_RUNS=500 just api-test-integration
 */
function intFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
const SEED = intFromEnv('PROP_SEED', 20_261_217);
const RUNS = intFromEnv('PROP_RUNS', 50);

const CELLS = 64;
const UNDO_STACK_SIZE = 20;
const PARTICIPANTS = ['p0', 'p1', 'p2'];
// Every fourth cell is not paintable, the other cells expect color 1, 2 or 3.
const TARGET = Array.from({ length: CELLS }, (_, i) =>
  i % 4 === 0 ? 0 : 1 + (i % 3),
);

let db: TestDatabase;
let testApp: TestApp;
let engine: RoomEngine;

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
  engine = testApp.app.get(RoomEngine);
  await testApp.redis.flushdb();
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

// ---------------------------------------------------------------------------
//  Reference model: the rules of painting and undoing, written as simply as
//  possible and independently of the Lua scripts.
// ---------------------------------------------------------------------------

function at(values: readonly number[], index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError(`No cell at ${index}`);
  return value;
}

interface LedgerEntry {
  firstPrev: number;
  lastSeq: number;
  firstSeq: number;
}

type Outcome =
  | { kind: 'rejected'; code: string }
  | { kind: 'noop' }
  | { kind: 'applied'; seq: number }
  | { kind: 'undone'; seq: number; restored: number };

class ReferenceModel {
  readonly grid: number[] = Array.from({ length: CELLS }, () => 0);
  seq = 0;
  private readonly cellSeq: number[] = Array.from({ length: CELLS }, () => 0);
  private readonly ledgers = new Map<string, Map<number, LedgerEntry>>();
  private readonly stacks = new Map<string, string[]>();

  paint(
    participant: string,
    actionId: string,
    cells: readonly [number, number][],
  ): Outcome {
    const finalValues = new Map<number, number>();
    for (const [index, color] of cells) finalValues.set(index, color);
    for (const index of finalValues.keys()) {
      if (at(TARGET, index) === 0) {
        return { kind: 'rejected', code: 'CELL_NOT_PAINTABLE' };
      }
    }
    const changed = [...finalValues.entries()].filter(
      ([index, color]) => at(this.grid, index) !== color,
    );
    if (changed.length === 0) return { kind: 'noop' };

    const key = `${participant}:${actionId}`;
    let ledger = this.ledgers.get(key);
    if (ledger === undefined) {
      ledger = new Map();
      this.ledgers.set(key, ledger);
      const stack = this.stacks.get(participant) ?? [];
      stack.unshift(actionId);
      stack.splice(UNDO_STACK_SIZE);
      this.stacks.set(participant, stack);
    }

    this.seq += 1;
    for (const [index, color] of changed) {
      const entry = ledger.get(index);
      ledger.set(index, {
        firstPrev: entry?.firstPrev ?? at(this.grid, index),
        lastSeq: this.seq,
        firstSeq: entry?.firstSeq ?? at(this.cellSeq, index),
      });
      this.grid[index] = color;
      this.cellSeq[index] = this.seq;
    }
    return { kind: 'applied', seq: this.seq };
  }

  undo(participant: string): Outcome {
    const stack = this.stacks.get(participant) ?? [];
    const actionId = stack.shift();
    if (actionId === undefined) {
      return { kind: 'rejected', code: 'NOTHING_TO_UNDO' };
    }
    const key = `${participant}:${actionId}`;
    const ledger = this.ledgers.get(key) ?? new Map<number, LedgerEntry>();

    this.seq += 1;
    let restored = 0;
    for (const [index, entry] of ledger) {
      // Only a cell that nobody wrote since the gesture is given back.
      if (at(this.cellSeq, index) !== entry.lastSeq) continue;
      if (at(this.grid, index) !== entry.firstPrev) {
        this.grid[index] = entry.firstPrev;
        restored += 1;
      }
      this.cellSeq[index] = entry.firstSeq;
    }
    this.ledgers.delete(key);
    return { kind: 'undone', seq: this.seq, restored };
  }
}

// ---------------------------------------------------------------------------
//  Commands
// ---------------------------------------------------------------------------

type Command =
  | { kind: 'paint'; who: string; gesture: number; cells: [number, number][] }
  | { kind: 'undo'; who: string };

const participant = fc.constantFrom(...PARTICIPANTS);

const paintCommand = fc
  .record({
    who: participant,
    gesture: fc.integer({ min: 0, max: 5 }),
    cells: fc.array(
      fc.tuple(
        fc.integer({ min: 0, max: CELLS - 1 }),
        fc.integer({ min: 0, max: 3 }),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  })
  .map((value): Command => ({ kind: 'paint', ...value }));

const undoCommand = fc
  .record({ who: participant })
  .map((value): Command => ({ kind: 'undo', ...value }));

const commands = fc.array(fc.oneof(paintCommand, undoCommand), {
  minLength: 1,
  maxLength: 40,
});

async function observe(run: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) {
      return { kind: 'rejected', code: error.code };
    }
    throw error;
  }
}

const drawingPayloadSchema = z.object({
  cells: z.array(cellWriteSchema),
  prev: z.array(z.number().int()),
});

/**
 * Independent of the scripts: an undo may only restore a cell whose current
 * value is exactly what the undone gesture last wrote on it. A cell that
 * somebody else changed since can therefore never be touched.
 */
function assertUndoOnlyTouchesCellsStillHoldingTheGesture(
  events: readonly StoredEvent[],
): void {
  const lastWritten = new Map<string, Map<number, number>>();
  for (const event of events) {
    if (event.type === 'CELLS_PAINTED') {
      const key = `${event.participantId}:${event.actionId}`;
      const written = lastWritten.get(key) ?? new Map<number, number>();
      const { cells } = drawingPayloadSchema.parse(event.payload);
      for (const [index, color] of cells) written.set(index, color);
      lastWritten.set(key, written);
    } else if (event.type === 'ACTION_UNDONE') {
      const key = `${event.participantId}:${event.actionId}`;
      const written = lastWritten.get(key);
      const { cells, prev } = drawingPayloadSchema.parse(event.payload);
      cells.forEach(([index], position) => {
        expect(written?.get(index)).toBe(prev[position]);
      });
      lastWritten.delete(key);
    }
  }
}

describe('engine properties', () => {
  it('matches the reference model and replays to the live grid', async () => {
    await fc.assert(
      fc.asyncProperty(commands, async (sequence) => {
        const roomId = randomUUID();
        await engine.activate({
          roomId,
          puzzleId: randomUUID(),
          width: 8,
          height: 8,
          colorCount: 3,
          paintableCells: TARGET.filter((value) => value !== 0).length,
          targetGrid: encodeGrid(TARGET),
        });
        const model = new ReferenceModel();

        for (const command of sequence) {
          let expected: Outcome;
          let actual: Outcome;
          if (command.kind === 'paint') {
            const actionId = `g${command.gesture}`;
            expected = model.paint(command.who, actionId, command.cells);
            actual = await observe(async () => {
              const result = await engine.paint(roomId, command.who, {
                opId: randomUUID(),
                actionId,
                cells: command.cells,
              });
              if (result.kind === 'noop') return { kind: 'noop' };
              if (result.kind === 'applied') {
                return { kind: 'applied', seq: result.seq };
              }
              throw new Error('Unexpected duplicate');
            });
          } else {
            expected = model.undo(command.who);
            actual = await observe(async () => {
              const result = await engine.undo(roomId, command.who, {
                opId: randomUUID(),
              });
              if (result.kind === 'applied') {
                return {
                  kind: 'undone',
                  seq: result.seq,
                  restored: result.restored,
                };
              }
              throw new Error('Unexpected duplicate');
            });
          }
          expect(actual).toEqual(expected);

          const snapshot = await engine.snapshot(roomId);
          expect(snapshot.grid).toBe(encodeGrid(model.grid));
          expect(snapshot.seq).toBe(model.seq);
        }

        // The journal alone gives back the live state.
        const entries = (
          await testApp.redis.xrange(roomKeys(roomId).events, '-', '+')
        ).map(parseStreamEntry);
        expect(entries.map((event) => event.seq)).toEqual(
          Array.from({ length: model.seq }, (_, i) => i + 1),
        );

        const snapshot = await engine.snapshot(roomId);
        expect(encodeGrid(replayGrid(CELLS, entries))).toBe(snapshot.grid);

        // The counter of correct cells equals what the grid says.
        const painted = decodeGrid(snapshot.grid);
        const correct = TARGET.filter(
          (value, i) => value !== 0 && painted[i] === value,
        ).length;
        expect(snapshot.correctCells).toBe(correct);

        assertUndoOnlyTouchesCellsStillHoldingTheGesture(entries);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

import { z } from 'zod';
import { drawingCellsSchema, type StoredEvent } from '../../protocol/events.js';

export const participantStatsSchema = z.strictObject({
  cellsPainted: z.number().int().nonnegative(),
  cellsCorrect: z.number().int().nonnegative(),
  actions: z.number().int().nonnegative(),
  undos: z.number().int().nonnegative(),
});

export type ParticipantStats = z.output<typeof participantStatsSchema>;

export const EMPTY_STATS: ParticipantStats = {
  cellsPainted: 0,
  cellsCorrect: 0,
  actions: 0,
  undos: 0,
};

interface Tally {
  cellsPainted: number;
  actions: Set<string>;
  undos: number;
}

/**
 * Per participant summary of a room, computed from its journal in the order of seq.
 * ASSUMPTION: a cell belongs to the author of the last painting event that wrote
 * it. An undo gives the cells it restores back to their owner from before the
 * undone gesture (the first write of the gesture on the cell remembers it), the
 * same chain as the undo ledger of the engine.
 * ASSUMPTION: cellsPainted counts the cells written by painting events (a cell
 * painted twice counts twice), actions the distinct gestures, undos the undo events.
 */
export class StatsAccumulator {
  private readonly owners: (string | null)[];
  private readonly ledgers = new Map<string, Map<number, string | null>>();
  private readonly tallies = new Map<string, Tally>();

  constructor(private readonly cellCount: number) {
    this.owners = Array.from({ length: cellCount }, () => null);
  }

  apply(event: StoredEvent): void {
    if (event.type !== 'CELLS_PAINTED' && event.type !== 'ACTION_UNDONE') {
      return;
    }
    const { participantId, actionId } = event;
    if (participantId === null || actionId === null) {
      throw new Error(
        `The drawing event ${event.seq} has no author or gesture`,
      );
    }
    const { cells } = drawingCellsSchema.parse(event.payload);
    const key = `${participantId}:${actionId}`;
    const tally = this.tallyOf(participantId);

    if (event.type === 'CELLS_PAINTED') {
      let ledger = this.ledgers.get(key);
      if (ledger === undefined) {
        ledger = new Map();
        this.ledgers.set(key, ledger);
      }
      for (const [index] of cells) {
        this.assertInGrid(event.seq, index);
        if (!ledger.has(index)) ledger.set(index, this.owners[index] ?? null);
        this.owners[index] = participantId;
      }
      tally.cellsPainted += cells.length;
      tally.actions.add(actionId);
      return;
    }

    const ledger = this.ledgers.get(key);
    for (const [index] of cells) {
      this.assertInGrid(event.seq, index);
      this.owners[index] = ledger?.get(index) ?? null;
    }
    this.ledgers.delete(key);
    tally.undos += 1;
  }

  /** Every participant that authored a drawing event, with the cells that are right in the final grid. */
  finish(
    finalGrid: ArrayLike<number>,
    target: ArrayLike<number>,
  ): Map<string, ParticipantStats> {
    const correct = new Map<string, number>();
    for (let i = 0; i < this.cellCount; i += 1) {
      const owner = this.owners[i];
      const expected = target[i];
      if (owner === null || owner === undefined) continue;
      if (expected === undefined || expected === 0) continue;
      if (finalGrid[i] === expected) {
        correct.set(owner, (correct.get(owner) ?? 0) + 1);
      }
    }

    const result = new Map<string, ParticipantStats>();
    for (const [participantId, tally] of this.tallies) {
      result.set(participantId, {
        cellsPainted: tally.cellsPainted,
        cellsCorrect: correct.get(participantId) ?? 0,
        actions: tally.actions.size,
        undos: tally.undos,
      });
    }
    return result;
  }

  private tallyOf(participantId: string): Tally {
    let tally = this.tallies.get(participantId);
    if (tally === undefined) {
      tally = { cellsPainted: 0, actions: new Set(), undos: 0 };
      this.tallies.set(participantId, tally);
    }
    return tally;
  }

  private assertInGrid(seq: number, index: number): void {
    if (index < 0 || index >= this.cellCount) {
      throw new RangeError(
        `Event ${seq} writes the cell ${index}, outside a grid of ${this.cellCount} cells`,
      );
    }
  }
}

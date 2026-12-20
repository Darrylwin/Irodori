import {
  type ClosingStatus,
  closingStatusOf,
  drawingCellsSchema,
  type EventType,
  isDrawingEvent,
} from '../../protocol/events.js';

export interface ReplayEvent {
  seq: number;
  type: EventType;
  payload: unknown;
}

/**
 * Rebuilds the painted grid from the journal, one event at a time (a rebuild
 * reads the journal page by page). Only the cells of CELLS_PAINTED and
 * ACTION_UNDONE are applied, in the order of seq: an event records a result,
 * so replaying needs no resolution logic.
 * `cellSeq` holds, for every cell, the seq of the last event that wrote it.
 * `closingStatus` is the status that a closing event announced, if one was seen.
 */
export class Replayer {
  readonly grid: Uint8Array;
  readonly cellSeq: Uint32Array;
  private last = 0;
  private closed: ClosingStatus | undefined;

  constructor(private readonly cellCount: number) {
    this.grid = new Uint8Array(cellCount);
    this.cellSeq = new Uint32Array(cellCount);
  }

  /** Seq of the last event applied, 0 before the first. */
  get lastSeq(): number {
    return this.last;
  }

  get closingStatus(): ClosingStatus | undefined {
    return this.closed;
  }

  apply(event: ReplayEvent): void {
    if (event.seq <= this.last) {
      throw new Error(
        `Events must come in strictly increasing seq order (got ${event.seq} after ${this.last})`,
      );
    }
    this.last = event.seq;
    const closing = closingStatusOf(event.type);
    if (closing !== undefined) this.closed = closing;
    if (!isDrawingEvent(event.type)) return;

    const { cells } = drawingCellsSchema.parse(event.payload);
    for (const [index, color] of cells) {
      if (index < 0 || index >= this.cellCount) {
        throw new RangeError(
          `Event ${event.seq} writes the cell ${index}, outside a grid of ${this.cellCount} cells`,
        );
      }
      this.grid[index] = color;
      this.cellSeq[index] = event.seq;
    }
  }
}

/** Rebuilds the painted grid from a complete list of events. */
export function replayGrid(
  cellCount: number,
  events: Iterable<ReplayEvent>,
): Uint8Array {
  const replayer = new Replayer(cellCount);
  for (const event of events) replayer.apply(event);
  return replayer.grid;
}

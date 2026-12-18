import {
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
 * Rebuilds the painted grid from the journal. Only the cells of CELLS_PAINTED
 * and ACTION_UNDONE are applied, in the order of seq: an event records a
 * result, so replaying needs no resolution logic.
 */
export function replayGrid(
  cellCount: number,
  events: Iterable<ReplayEvent>,
): Uint8Array {
  const grid = new Uint8Array(cellCount);
  let lastSeq = 0;
  for (const event of events) {
    if (event.seq <= lastSeq) {
      throw new Error(
        `Events must come in strictly increasing seq order (got ${event.seq} after ${lastSeq})`,
      );
    }
    lastSeq = event.seq;
    if (!isDrawingEvent(event.type)) continue;

    const { cells } = drawingCellsSchema.parse(event.payload);
    for (const [index, color] of cells) {
      if (index < 0 || index >= cellCount) {
        throw new RangeError(
          `Event ${event.seq} writes the cell ${index}, outside a grid of ${cellCount} cells`,
        );
      }
      grid[index] = color;
    }
  }
  return grid;
}

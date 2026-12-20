import type { StoredEvent } from '../../protocol/events.js';
import { StatsAccumulator } from './room-stats.js';

let seq = 0;

function drawing(
  type: 'CELLS_PAINTED' | 'ACTION_UNDONE',
  participantId: string,
  actionId: string,
  cells: [number, number][],
): StoredEvent {
  seq += 1;
  return {
    seq,
    epoch: 0,
    type,
    participantId,
    actionId,
    occurredAt: 0,
    payload: { cells, prev: cells.map(() => 0) },
  };
}

beforeEach(() => {
  seq = 0;
});

describe('StatsAccumulator', () => {
  it('counts cells, distinct gestures and undos per participant', () => {
    const stats = new StatsAccumulator(4);
    stats.apply(drawing('CELLS_PAINTED', 'p1', 'a', [[0, 1]]));
    stats.apply(
      drawing('CELLS_PAINTED', 'p1', 'a', [
        [1, 1],
        [2, 1],
      ]),
    );
    stats.apply(drawing('CELLS_PAINTED', 'p1', 'b', [[3, 1]]));
    stats.apply(drawing('ACTION_UNDONE', 'p1', 'b', [[3, 0]]));

    const result = stats.finish([1, 1, 1, 0], [1, 1, 1, 1]).get('p1');
    expect(result).toEqual({
      cellsPainted: 4,
      cellsCorrect: 3,
      actions: 2,
      undos: 1,
    });
  });

  it('gives a cell to its last author, and only when its final value is right', () => {
    const stats = new StatsAccumulator(2);
    stats.apply(
      drawing('CELLS_PAINTED', 'p1', 'a', [
        [0, 1],
        [1, 1],
      ]),
    );
    stats.apply(
      drawing('CELLS_PAINTED', 'p2', 'b', [
        [0, 1],
        [1, 2],
      ]),
    );

    const result = stats.finish([1, 2], [1, 1]);
    expect(result.get('p1')?.cellsCorrect).toBe(0);
    expect(result.get('p2')?.cellsCorrect).toBe(1);
  });

  it('gives a restored cell back to the author from before the undone gesture', () => {
    const stats = new StatsAccumulator(1);
    stats.apply(drawing('CELLS_PAINTED', 'p1', 'a', [[0, 1]]));
    stats.apply(drawing('CELLS_PAINTED', 'p2', 'b', [[0, 2]]));
    stats.apply(drawing('ACTION_UNDONE', 'p2', 'b', [[0, 1]]));

    const result = stats.finish([1], [1]);
    expect(result.get('p1')?.cellsCorrect).toBe(1);
    expect(result.get('p2')?.cellsCorrect).toBe(0);
    expect(result.get('p2')?.undos).toBe(1);
  });

  it('leaves an unrestored cell to its owner when the undo does not list it', () => {
    const stats = new StatsAccumulator(2);
    stats.apply(
      drawing('CELLS_PAINTED', 'p1', 'a', [
        [0, 1],
        [1, 1],
      ]),
    );
    stats.apply(drawing('CELLS_PAINTED', 'p2', 'b', [[1, 2]]));
    stats.apply(drawing('ACTION_UNDONE', 'p1', 'a', [[0, 0]]));

    const result = stats.finish([0, 2], [1, 2]);
    expect(result.get('p1')?.cellsCorrect).toBe(0);
    expect(result.get('p2')?.cellsCorrect).toBe(1);
  });

  it('ignores the events that are not drawing events', () => {
    const stats = new StatsAccumulator(1);
    stats.apply({
      seq: 1,
      epoch: 0,
      type: 'MEMBER_JOINED',
      participantId: 'p1',
      actionId: null,
      occurredAt: 0,
      payload: {},
    });
    expect(stats.finish([0], [1]).size).toBe(0);
  });

  it('refuses a cell outside the grid', () => {
    const stats = new StatsAccumulator(1);
    expect(() => {
      stats.apply(drawing('CELLS_PAINTED', 'p1', 'a', [[1, 1]]));
    }).toThrow(RangeError);
  });
});

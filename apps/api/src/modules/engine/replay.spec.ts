import { encodeGrid } from '../../common/grid-codec.js';
import { replayGrid, type ReplayEvent } from './replay.js';

const painted = (seq: number, cells: [number, number][]): ReplayEvent => ({
  seq,
  type: 'CELLS_PAINTED',
  payload: { cells, prev: cells.map(() => 0) },
});

const undone = (seq: number, cells: [number, number][]): ReplayEvent => ({
  seq,
  type: 'ACTION_UNDONE',
  payload: { cells, prev: cells.map(() => 0) },
});

describe('replayGrid', () => {
  it('starts from an empty grid', () => {
    expect(encodeGrid(replayGrid(4, []))).toBe('0000');
  });

  it('applies painted cells in order, the last write winning', () => {
    const grid = replayGrid(4, [
      painted(1, [
        [0, 1],
        [1, 2],
      ]),
      painted(2, [[1, 3]]),
    ]);
    expect(encodeGrid(grid)).toBe('1300');
  });

  it('applies the cells of an undo like any other write', () => {
    const grid = replayGrid(4, [painted(1, [[2, 3]]), undone(2, [[2, 0]])]);
    expect(encodeGrid(grid)).toBe('0000');
  });

  it('accepts an undo without cells, including the {} that Lua produces', () => {
    const grid = replayGrid(4, [
      painted(1, [[2, 3]]),
      { seq: 2, type: 'ACTION_UNDONE', payload: { cells: {}, prev: {} } },
    ]);
    expect(encodeGrid(grid)).toBe('0030');
  });

  it('ignores the events that are not drawing events', () => {
    const grid = replayGrid(4, [
      { seq: 1, type: 'MEMBER_JOINED', payload: { cells: [[0, 9]] } },
      painted(2, [[0, 1]]),
      { seq: 3, type: 'ROOM_ENDED', payload: {} },
    ]);
    expect(encodeGrid(grid)).toBe('1000');
  });

  it('refuses events that are not in increasing seq order', () => {
    expect(() =>
      replayGrid(4, [painted(2, [[0, 1]]), painted(2, [[1, 1]])]),
    ).toThrow(/increasing/);
    expect(() =>
      replayGrid(4, [painted(3, [[0, 1]]), painted(2, [[1, 1]])]),
    ).toThrow(/increasing/);
  });

  it('refuses a cell outside the grid', () => {
    expect(() => replayGrid(4, [painted(1, [[4, 1]])])).toThrow(RangeError);
    expect(() => replayGrid(4, [painted(1, [[-1, 1]])])).toThrow(RangeError);
  });
});

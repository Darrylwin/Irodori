import { Replayer, type ReplayEvent } from './replay.js';

const painted = (seq: number, cells: [number, number][]): ReplayEvent => ({
  seq,
  type: 'CELLS_PAINTED',
  payload: { cells, prev: cells.map(() => 0) },
});

describe('Replayer', () => {
  it('starts empty', () => {
    const replayer = new Replayer(4);
    expect(Array.from(replayer.grid)).toEqual([0, 0, 0, 0]);
    expect(Array.from(replayer.cellSeq)).toEqual([0, 0, 0, 0]);
    expect(replayer.lastSeq).toBe(0);
  });

  it('records the seq of the last event that wrote each cell', () => {
    const replayer = new Replayer(4);
    replayer.apply(painted(1, [[0, 1]]));
    replayer.apply({ seq: 2, type: 'MEMBER_JOINED', payload: {} });
    replayer.apply(
      painted(3, [
        [0, 2],
        [2, 3],
      ]),
    );
    expect(Array.from(replayer.grid)).toEqual([2, 0, 3, 0]);
    expect(Array.from(replayer.cellSeq)).toEqual([3, 0, 3, 0]);
    expect(replayer.lastSeq).toBe(3);
  });

  it('counts an undo like any other write', () => {
    const replayer = new Replayer(2);
    replayer.apply(painted(1, [[1, 2]]));
    replayer.apply({
      seq: 2,
      type: 'ACTION_UNDONE',
      payload: { cells: [[1, 0]], prev: [2] },
    });
    expect(Array.from(replayer.grid)).toEqual([0, 0]);
    expect(Array.from(replayer.cellSeq)).toEqual([0, 2]);
  });

  it('refuses a seq that does not increase and a cell outside the grid', () => {
    const replayer = new Replayer(2);
    replayer.apply(painted(2, [[0, 1]]));
    expect(() => {
      replayer.apply(painted(2, [[1, 1]]));
    }).toThrow(/increasing/);
    expect(() => {
      replayer.apply(painted(3, [[2, 1]]));
    }).toThrow(RangeError);
  });

  it('remembers the status that a closing event announced', () => {
    const replayer = new Replayer(2);
    expect(replayer.closingStatus).toBeUndefined();
    replayer.apply({ seq: 1, type: 'MEMBER_JOINED', payload: {} });
    expect(replayer.closingStatus).toBeUndefined();
    replayer.apply({ seq: 2, type: 'ROOM_ENDED', payload: {} });
    expect(replayer.closingStatus).toBe('ENDED');
  });
});

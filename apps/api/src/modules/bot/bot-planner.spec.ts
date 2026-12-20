import { planRegion } from './bot-planner.js';

// 4x4, row by row.
const TARGET = [1, 1, 0, 2, 1, 1, 0, 2, 0, 0, 0, 0, 3, 3, 3, 3];
const EMPTY = TARGET.map(() => 0);
const WIDE = { cx: 0, cy: 0, radius: 8 };

describe('planRegion', () => {
  it('starts at the nearest wrong cell and grows over the cells of the same color', () => {
    expect(
      planRegion({
        grid: EMPTY,
        target: TARGET,
        width: 4,
        height: 4,
        zone: WIDE,
      }),
    ).toEqual({ color: 1, cells: [0, 1, 4, 5] });
  });

  it('leaves the cells that are already right alone, and breaks a tie by the lowest index', () => {
    const grid = [...EMPTY];
    grid[0] = 1;
    expect(
      planRegion({ grid, target: TARGET, width: 4, height: 4, zone: WIDE }),
    ).toEqual({ color: 1, cells: [1, 5, 4] });
  });

  it('stays inside the zone', () => {
    expect(
      planRegion({
        grid: EMPTY,
        target: TARGET,
        width: 4,
        height: 4,
        zone: { cx: 3, cy: 3, radius: 1 },
      }),
    ).toEqual({ color: 3, cells: [15, 14] });
  });

  it('has nothing to do when the zone is right', () => {
    expect(
      planRegion({
        grid: TARGET,
        target: TARGET,
        width: 4,
        height: 4,
        zone: WIDE,
      }),
    ).toBeNull();
  });

  it('never plans a cell that cannot be painted', () => {
    const plan = planRegion({
      grid: EMPTY,
      target: TARGET,
      width: 4,
      height: 4,
      zone: WIDE,
    });
    for (const cell of plan?.cells ?? []) expect(TARGET[cell]).not.toBe(0);
  });
});

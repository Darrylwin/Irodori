import { describe, expect, it } from 'vitest';
import {
  cleanIsolatedCells,
  measureGrid,
  renumberByFrequency,
} from './grid.js';

describe('renumberByFrequency', () => {
  it('numbers the colors by decreasing use and keeps the masked cells at 0', () => {
    const result = renumberByFrequency(
      [1, 1, 2, 3, 3, 3, 0],
      ['#AAAAAA', '#BBBBBB', '#CCCCCC'],
    );
    expect(result.palette).toEqual(['#CCCCCC', '#AAAAAA', '#BBBBBB']);
    expect(result.cells).toEqual([2, 2, 3, 1, 1, 1, 0]);
  });

  it('merges two entries that share a hex', () => {
    const result = renumberByFrequency(
      [1, 2, 3],
      ['#AAAAAA', '#AAAAAA', '#BBBBBB'],
    );
    expect(result.palette).toEqual(['#AAAAAA', '#BBBBBB']);
    expect(result.cells).toEqual([1, 1, 2]);
  });

  it('drops a color that no cell uses', () => {
    const result = renumberByFrequency(
      [1, 3, 3],
      ['#AAAAAA', '#BBBBBB', '#CCCCCC'],
    );
    expect(result.palette).toEqual(['#CCCCCC', '#AAAAAA']);
    expect(result.cells).toEqual([2, 1, 1]);
  });
});

describe('cleanIsolatedCells', () => {
  it('gives an isolated cell the color of its neighbours', () => {
    expect(cleanIsolatedCells([1, 1, 1, 1, 2, 1, 1, 1, 1], 3, 3)).toEqual([
      1, 1, 1, 1, 1, 1, 1, 1, 1,
    ]);
  });

  it('handles a corner, which has two neighbours', () => {
    expect(cleanIsolatedCells([1, 2, 2, 2], 2, 2)).toEqual([2, 2, 2, 2]);
  });

  it('leaves alone a cell whose neighbours are all masked', () => {
    expect(cleanIsolatedCells([1, 0], 2, 1)).toEqual([1, 0]);
  });

  it('never paints a masked cell', () => {
    expect(cleanIsolatedCells([0, 1, 0, 1, 2, 1, 0, 1, 0], 3, 3)).toContain(0);
  });

  it('does not change a grid without isolated cell', () => {
    const grid = [1, 1, 2, 2];
    expect(cleanIsolatedCells(grid, 2, 2)).toEqual(grid);
  });
});

describe('measureGrid', () => {
  it('counts the paintable cells, the regions and the isolated cells', () => {
    const stats = measureGrid([1, 1, 1, 1, 2, 1, 1, 1, 1], 3, 3);
    expect(stats.paintableCells).toBe(9);
    expect(stats.regions).toBe(2);
    expect(stats.isolatedCells).toBe(1);
    expect(stats.isolatedShare).toBeCloseTo(1 / 9, 10);
  });

  it('does not count a masked cell', () => {
    const stats = measureGrid([0, 1, 1, 0], 2, 2);
    expect(stats.paintableCells).toBe(2);
    expect(stats.regions).toBe(2);
  });
});

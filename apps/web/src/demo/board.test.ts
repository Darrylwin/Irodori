import { describe, expect, it } from 'vitest';
import { botStep, createBoard, initialGrid, paint, progress } from './board';

const board = createBoard({ palette: [], rows: ['12', '31'] }, 1);

describe('board', () => {
  it('starts with the background painted', () => {
    expect(initialGrid(board)).toEqual([1, 0, 0, 1]);
  });

  it('never changes a locked or unknown cell', () => {
    const grid = initialGrid(board);
    expect(paint(board, grid, 0, 2)).toBe(grid);
    expect(paint(board, grid, 9, 2)).toBe(grid);
  });

  it('counts only the cells to paint', () => {
    const grid = paint(board, initialGrid(board), 1, 2);
    expect(progress(board, grid)).toEqual({
      correct: 1,
      total: 2,
      complete: false,
    });
  });

  it('lets a wrong cell be erased', () => {
    const wrong = paint(board, initialGrid(board), 1, 3);
    expect(paint(board, wrong, 1, 0)).toEqual(initialGrid(board));
  });

  it('is completed by the bot', () => {
    let grid = paint(board, initialGrid(board), 1, 3);
    grid = botStep(board, botStep(board, grid));
    expect(progress(board, grid).complete).toBe(true);
    expect(botStep(board, grid)).toBe(grid);
  });
});

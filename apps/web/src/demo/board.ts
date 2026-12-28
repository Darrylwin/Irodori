export type Color = { number: number; hex: string };

export type PuzzleFile = { palette: Color[]; rows: string[] };

export type Board = {
  width: number;
  palette: Color[];
  target: number[];
  /** Color already painted when the demo starts, locked. */
  background: number;
};

export function createBoard(file: PuzzleFile, background: number): Board {
  return {
    width: file.rows[0]?.length ?? 0,
    palette: file.palette,
    target: file.rows
      .join('')
      .split('')
      .map((cell) => parseInt(cell, 36)),
    background,
  };
}

export function isLocked(board: Board, index: number): boolean {
  return board.target[index] === board.background;
}

export function initialGrid(board: Board): number[] {
  return board.target.map((color) => (color === board.background ? color : 0));
}

/** Returns the same array when nothing changes. Zero erases. */
export function paint(
  board: Board,
  grid: number[],
  index: number,
  color: number,
): number[] {
  if (
    index < 0 ||
    index >= grid.length ||
    isLocked(board, index) ||
    grid[index] === color
  ) {
    return grid;
  }
  return grid.map((current, i) => (i === index ? color : current));
}

export function progress(board: Board, grid: number[]) {
  let correct = 0;
  let total = 0;
  board.target.forEach((color, i) => {
    if (!isLocked(board, i)) {
      total += 1;
      if (grid[i] === color) correct += 1;
    }
  });
  return { correct, total, complete: correct === total };
}

/** The bot fixes the first cell that is not right yet. */
export function botStep(board: Board, grid: number[]): number[] {
  const index = board.target.findIndex((color, i) => grid[i] !== color);
  return index < 0 ? grid : paint(board, grid, index, board.target[index] ?? 0);
}

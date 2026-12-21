/**
 * ASSUMPTION: "cells" in the difficulty formula are the cells that can be painted.
 * 1 + (cells >= 1500) + (cells >= 3000) + (colors >= 10) + (colors >= 14).
 */
export function difficultyOf(
  paintableCells: number,
  colorCount: number,
): number {
  return (
    1 +
    Number(paintableCells >= 1_500) +
    Number(paintableCells >= 3_000) +
    Number(colorCount >= 10) +
    Number(colorCount >= 14)
  );
}

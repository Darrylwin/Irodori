import { nth } from './util.js';

export interface NumberedGrid {
  /** 0 for a cell that cannot be painted, 1 to K otherwise. */
  cells: number[];
  /** Palette, the color number n being at index n - 1. */
  palette: string[];
}

export interface GridStats {
  paintableCells: number;
  regions: number;
  isolatedCells: number;
  /** isolatedCells / paintableCells. */
  isolatedShare: number;
}

function neighboursOf(index: number, width: number, height: number): number[] {
  const x = index % width;
  const y = Math.floor(index / width);
  const found: number[] = [];
  if (x > 0) found.push(index - 1);
  if (x < width - 1) found.push(index + 1);
  if (y > 0) found.push(index - width);
  if (y < height - 1) found.push(index + width);
  return found;
}

/**
 * Numbers the colors by decreasing use (the most used is 1, a tie goes to the
 * smaller hex), merges entries that share a hex and drops the unused ones.
 * `cells` holds 0 for a cell that cannot be painted, else a 1 based index into `hexes`.
 */
export function renumberByFrequency(
  cells: readonly number[],
  hexes: readonly string[],
): NumberedGrid {
  const counts = new Map<string, number>();
  for (const cell of cells) {
    if (cell === 0) continue;
    const hex = nth(hexes, cell - 1);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  const palette = Array.from(counts.entries())
    .sort(([hexA, countA], [hexB, countB]) => {
      if (countA !== countB) return countB - countA;
      return hexA < hexB ? -1 : hexA > hexB ? 1 : 0;
    })
    .map(([hex]) => hex);
  const numbers = new Map(
    palette.map((hex, index): [string, number] => [hex, index + 1]),
  );
  return {
    cells: cells.map((cell) =>
      cell === 0 ? 0 : (numbers.get(nth(hexes, cell - 1)) ?? 0),
    ),
    palette,
  };
}

/**
 * A cell whose neighbours all have another value takes the most frequent value
 * among its neighbours that can be painted (the smaller number on a tie). Each
 * pass reads the previous state, so the result does not depend on the order of
 * the cells. A cell with only masked neighbours is left alone.
 */
export function cleanIsolatedCells(
  cells: readonly number[],
  width: number,
  height: number,
  passes = 2,
): number[] {
  let current = Array.from(cells);
  for (let pass = 0; pass < passes; pass += 1) {
    const next = Array.from(current);
    for (let index = 0; index < current.length; index += 1) {
      const value = nth(current, index);
      if (value === 0) continue;
      const around = neighboursOf(index, width, height).map((other) =>
        nth(current, other),
      );
      if (around.length === 0 || around.includes(value)) continue;

      const votes = new Map<number, number>();
      for (const neighbour of around) {
        if (neighbour !== 0) {
          votes.set(neighbour, (votes.get(neighbour) ?? 0) + 1);
        }
      }
      let best: number | undefined;
      let bestVotes = 0;
      for (const [candidate, count] of votes) {
        if (
          count > bestVotes ||
          (count === bestVotes && best !== undefined && candidate < best)
        ) {
          best = candidate;
          bestVotes = count;
        }
      }
      if (best !== undefined) next[index] = best;
    }
    current = next;
  }
  return current;
}

export function measureGrid(
  cells: readonly number[],
  width: number,
  height: number,
): GridStats {
  let paintableCells = 0;
  let isolatedCells = 0;
  let regions = 0;
  const seen = new Set<number>();

  for (let start = 0; start < cells.length; start += 1) {
    const value = nth(cells, start);
    if (value === 0) continue;
    paintableCells += 1;

    const around = neighboursOf(start, width, height);
    if (
      around.length > 0 &&
      around.every((other) => nth(cells, other) !== value)
    ) {
      isolatedCells += 1;
    }

    if (seen.has(start)) continue;
    regions += 1;
    seen.add(start);
    const stack = [start];
    for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
      for (const other of neighboursOf(top, width, height)) {
        if (!seen.has(other) && nth(cells, other) === value) {
          seen.add(other);
          stack.push(other);
        }
      }
    }
  }

  return {
    paintableCells,
    regions,
    isolatedCells,
    isolatedShare: paintableCells === 0 ? 0 : isolatedCells / paintableCells,
  };
}

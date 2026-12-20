export interface BotZone {
  cx: number;
  cy: number;
  radius: number;
}

export interface PlanInput {
  /** Painted grid, one value per cell. */
  grid: ArrayLike<number>;
  /** Target grid, 0 for a cell that cannot be painted. */
  target: ArrayLike<number>;
  width: number;
  height: number;
  zone: BotZone;
}

export interface RegionPlan {
  color: number;
  /** Cell indexes in the order of painting. */
  cells: number[];
}

/**
 * The next piece of work of the bot: the wrong cell of the zone that is nearest
 * to its center (the lowest index on a tie), grown by 4-neighbourhood over the
 * wrong cells of the zone that expect the same color. Null when the zone is done.
 * ASSUMPTION: distance to the center is the euclidean one, the zone is a square
 * (Chebyshev distance), and a region only holds cells that are wrong.
 */
export function planRegion(input: PlanInput): RegionPlan | null {
  const { grid, target, width, height, zone } = input;

  const inZone = (i: number): boolean => {
    const x = i % width;
    const y = Math.floor(i / width);
    return (
      Math.max(Math.abs(x - zone.cx), Math.abs(y - zone.cy)) <= zone.radius
    );
  };
  const isWrong = (i: number): boolean => {
    const expected = target[i];
    return (
      expected !== undefined &&
      expected !== 0 &&
      grid[i] !== expected &&
      inZone(i)
    );
  };

  let start = -1;
  let best = Number.POSITIVE_INFINITY;
  const top = Math.max(0, zone.cy - zone.radius);
  const bottom = Math.min(height - 1, zone.cy + zone.radius);
  const left = Math.max(0, zone.cx - zone.radius);
  const right = Math.min(width - 1, zone.cx + zone.radius);
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const i = y * width + x;
      if (!isWrong(i)) continue;
      const distance = (x - zone.cx) ** 2 + (y - zone.cy) ** 2;
      if (distance < best) {
        best = distance;
        start = i;
      }
    }
  }
  const color = start < 0 ? undefined : target[start];
  if (color === undefined) return null;

  const cells = [start];
  const seen = new Set(cells);
  for (let head = 0; head < cells.length; head += 1) {
    const i = cells[head];
    if (i === undefined) break;
    const x = i % width;
    const y = Math.floor(i / width);
    const neighbours = [
      x > 0 ? i - 1 : -1,
      x < width - 1 ? i + 1 : -1,
      y > 0 ? i - width : -1,
      y < height - 1 ? i + width : -1,
    ];
    for (const next of neighbours) {
      if (next < 0 || seen.has(next) || target[next] !== color) continue;
      if (!isWrong(next)) continue;
      seen.add(next);
      cells.push(next);
    }
  }
  return { color, cells };
}

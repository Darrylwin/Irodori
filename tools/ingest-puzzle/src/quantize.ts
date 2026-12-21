import { type Lab, type Rgb, labDistanceSquared, rgbToLab } from './color.js';
import { nth } from './util.js';

export interface WeightedColor {
  rgb: Rgb;
  /** Number of pixels that have this color. */
  count: number;
}

export interface Palette {
  colors: Rgb[];
  /** Index of the color that is nearest to `color` in Lab space (the lowest index on a tie). */
  nearest(color: Rgb): number;
}

interface Entry {
  rgb: Rgb;
  lab: Lab;
  count: number;
  key: number;
}

interface Cluster {
  weight: number;
  l: number;
  a: number;
  b: number;
  r: number;
  g: number;
  blue: number;
}

const MAX_ITERATIONS = 50;

const keyOf = ({ r, g, b }: Rgb): number => r * 65_536 + g * 256 + b;

function nearestIndex(lab: Lab, centers: readonly Lab[]): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < centers.length; index += 1) {
    const distance = labDistanceSquared(lab, nth(centers, index));
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Deterministic seeding: the most frequent color first, then repeatedly the
 * color whose distance to the chosen ones, weighted by its pixel count, is the
 * largest. Rare outliers (noise) do not become centers before frequent colors.
 */
function seedCenters(entries: readonly Entry[], k: number): Lab[] {
  const wanted = Math.min(k, entries.length);
  const first = nth(entries, 0).lab;
  const centers: Lab[] = [first];
  const nearestSquared = entries.map((entry) =>
    labDistanceSquared(entry.lab, first),
  );

  while (centers.length < wanted) {
    let bestIndex = -1;
    let bestScore = 0;
    for (let index = 0; index < entries.length; index += 1) {
      const score = nth(nearestSquared, index) * nth(entries, index).count;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    const chosen = nth(entries, bestIndex).lab;
    centers.push(chosen);
    for (let index = 0; index < entries.length; index += 1) {
      nearestSquared[index] = Math.min(
        nth(nearestSquared, index),
        labDistanceSquared(nth(entries, index).lab, chosen),
      );
    }
  }
  return centers;
}

function summarize(
  entries: readonly Entry[],
  assignment: readonly number[],
  size: number,
): Cluster[] {
  const clusters = Array.from({ length: size }, (): Cluster => ({
    weight: 0,
    l: 0,
    a: 0,
    b: 0,
    r: 0,
    g: 0,
    blue: 0,
  }));
  entries.forEach((entry, index) => {
    const cluster = nth(clusters, nth(assignment, index));
    const { count } = entry;
    cluster.weight += count;
    cluster.l += entry.lab.l * count;
    cluster.a += entry.lab.a * count;
    cluster.b += entry.lab.b * count;
    cluster.r += entry.rgb.r * count;
    cluster.g += entry.rgb.g * count;
    cluster.blue += entry.rgb.b * count;
  });
  return clusters;
}

/**
 * Weighted k-means in Lab space over the distinct colors of an image. The same
 * input always gives the same palette. A cluster that loses all its colors keeps
 * its center and is dropped from the result.
 */
export function quantize(colors: readonly WeightedColor[], k: number): Palette {
  if (!Number.isInteger(k) || k < 1) {
    throw new RangeError('k must be a positive integer');
  }
  const entries: Entry[] = colors
    .filter((color) => color.count > 0)
    .map((color) => ({
      rgb: color.rgb,
      lab: rgbToLab(color.rgb),
      count: color.count,
      key: keyOf(color.rgb),
    }))
    .sort((p, q) => q.count - p.count || p.key - q.key);
  if (entries.length === 0) {
    throw new Error('There is no color to quantize');
  }

  let centers = seedCenters(entries, k);
  let assignment = entries.map(() => -1);
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    const next = entries.map((entry) => nearestIndex(entry.lab, centers));
    const stable = next.every((value, index) => value === assignment[index]);
    assignment = next;
    if (stable) break;
    const clusters = summarize(entries, assignment, centers.length);
    centers = clusters.map((cluster, index) =>
      cluster.weight === 0
        ? nth(centers, index)
        : {
            l: cluster.l / cluster.weight,
            a: cluster.a / cluster.weight,
            b: cluster.b / cluster.weight,
          },
    );
  }

  const clusters = summarize(entries, assignment, centers.length);
  const colorsOut: Rgb[] = [];
  const labs: Lab[] = [];
  clusters.forEach((cluster, index) => {
    if (cluster.weight === 0) return;
    colorsOut.push({
      r: Math.round(cluster.r / cluster.weight),
      g: Math.round(cluster.g / cluster.weight),
      b: Math.round(cluster.blue / cluster.weight),
    });
    labs.push(nth(centers, index));
  });

  return {
    colors: colorsOut,
    nearest: (color) => nearestIndex(rgbToLab(color), labs),
  };
}

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Rgb } from './color.js';
import { buildGrid, loadImage, type LoadedImage } from './pipeline.js';

const RED: Rgb = { r: 255, g: 0, b: 0 };
const BLUE: Rgb = { r: 0, g: 0, b: 255 };

function halves(masked: number[] = []): LoadedImage {
  const pixels = Array.from({ length: 64 }, (_, index) =>
    index % 8 < 4 ? RED : BLUE,
  );
  return {
    width: 8,
    height: 8,
    pixels,
    masked: pixels.map((_, index) => masked.includes(index)),
  };
}

describe('buildGrid', () => {
  it('numbers the colors by frequency and writes 0 for a masked cell', () => {
    const grid = buildGrid(halves([63]), 4);
    expect(grid.palette).toEqual(['#FF0000', '#0000FF']);
    expect(grid.cells).toHaveLength(64);
    expect(grid.cells[0]).toBe(1);
    expect(grid.cells[7]).toBe(2);
    expect(grid.cells[63]).toBe(0);
    expect(grid.stats.paintableCells).toBe(63);
    expect(grid.stats.isolatedCells).toBe(0);
  });

  it('never uses more colors than asked', () => {
    const pixels = Array.from({ length: 64 }, (_, index): Rgb => ({
      r: index * 4,
      g: 255 - index * 4,
      b: 80,
    }));
    const grid = buildGrid(
      { width: 8, height: 8, pixels, masked: pixels.map(() => false) },
      3,
    );
    expect(grid.palette.length).toBeLessThanOrEqual(3);
  });

  it('refuses an image that is entirely masked', () => {
    const everything = halves(Array.from({ length: 64 }, (_, index) => index));
    expect(() => buildGrid(everything, 4)).toThrow(/nothing to paint/);
  });
});

describe('loadImage', () => {
  let directory = '';

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'irodori-ingest-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function image(alpha: number): Promise<string> {
    const path = join(directory, 'input.png');
    await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha },
      },
    })
      .png()
      .toFile(path);
    return path;
  }

  const options = {
    width: 8,
    height: 8,
    kernel: 'nearest' as const,
    maskTransparent: false,
  };

  it('resizes the image and reads its pixels', async () => {
    const loaded = await loadImage(await image(1), options);
    expect(loaded.pixels).toHaveLength(64);
    expect(
      loaded.pixels.every((pixel) => pixel.r === 255 && pixel.g === 0),
    ).toBe(true);
    expect(loaded.masked.some(Boolean)).toBe(false);
  });

  it('composes transparency on white, or masks it on request', async () => {
    const path = await image(0);
    const flat = await loadImage(path, options);
    expect(
      flat.pixels.every((pixel) => pixel.g === 255 && pixel.b === 255),
    ).toBe(true);
    const masked = await loadImage(path, { ...options, maskTransparent: true });
    expect(masked.masked.every(Boolean)).toBe(true);
  });
});

import sharp from 'sharp';
import { type Rgb, toHex } from './color.js';
import {
  type GridStats,
  cleanIsolatedCells,
  measureGrid,
  renumberByFrequency,
} from './grid.js';
import { type WeightedColor, quantize } from './quantize.js';
import { nth } from './util.js';

export type Kernel = 'lanczos3' | 'nearest';

export interface LoadOptions {
  width: number;
  height: number;
  kernel: Kernel;
  maskTransparent: boolean;
}

export interface LoadedImage {
  width: number;
  height: number;
  /** Colors composed on a white background. */
  pixels: Rgb[];
  /** True for a cell that cannot be painted. */
  masked: boolean[];
}

export interface BuiltGrid {
  width: number;
  height: number;
  /** 0 for a cell that cannot be painted, 1 to K otherwise. */
  cells: number[];
  palette: string[];
  stats: GridStats;
}

/**
 * Reads an image, crops it around its center to the aspect ratio of the grid
 * and resizes it. Transparency is composed on white; with `maskTransparent`
 * the pixels that are mostly transparent become cells that cannot be painted.
 */
export async function loadImage(
  path: string,
  options: LoadOptions,
): Promise<LoadedImage> {
  const { width, height } = options;
  const { data, info } = await sharp(path)
    .rotate()
    .ensureAlpha()
    .resize(width, height, {
      fit: 'cover',
      position: 'centre',
      kernel: options.kernel,
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4 || info.width !== width || info.height !== height) {
    throw new Error(
      `Unexpected decoded image: ${info.width}x${info.height}, ${info.channels} channels`,
    );
  }

  const pixels: Rgb[] = [];
  const masked: boolean[] = [];
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    const alpha = data.readUInt8(offset + 3) / 255;
    const flat = (channel: number) =>
      Math.round(data.readUInt8(offset + channel) * alpha + 255 * (1 - alpha));
    pixels.push({ r: flat(0), g: flat(1), b: flat(2) });
    masked.push(options.maskTransparent && alpha < 0.5);
  }
  return { width, height, pixels, masked };
}

const keyOf = ({ r, g, b }: Rgb): number => r * 65_536 + g * 256 + b;

const fromKey = (key: number): Rgb => ({
  r: Math.floor(key / 65_536),
  g: Math.floor(key / 256) % 256,
  b: key % 256,
});

/**
 * Quantizes the image to at most `colors` colors, numbers them by frequency,
 * cleans the isolated cells, then drops the colors that are no longer used.
 */
export function buildGrid(image: LoadedImage, colors: number): BuiltGrid {
  const { width, height } = image;
  const counts = new Map<number, number>();
  image.pixels.forEach((pixel, index) => {
    if (nth(image.masked, index)) return;
    const key = keyOf(pixel);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  if (counts.size === 0) {
    throw new Error('Every pixel is transparent: there is nothing to paint');
  }

  const weighted: WeightedColor[] = Array.from(counts, ([key, count]) => ({
    rgb: fromKey(key),
    count,
  }));
  const palette = quantize(weighted, colors);
  const first = image.pixels.map((pixel, index) =>
    nth(image.masked, index) ? 0 : palette.nearest(pixel) + 1,
  );

  const numbered = renumberByFrequency(first, palette.colors.map(toHex));
  const cleaned = cleanIsolatedCells(numbered.cells, width, height);
  const final = renumberByFrequency(cleaned, numbered.palette);
  return {
    width,
    height,
    cells: final.cells,
    palette: final.palette,
    stats: measureGrid(final.cells, width, height),
  };
}

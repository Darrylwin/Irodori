import { nth } from './util.js';

export const ACCEPTED_LICENSES = [
  'CC0-1.0',
  'PUBLIC-DOMAIN',
  'ORIGINAL',
  'CC-BY-4.0',
] as const;

export type License = (typeof ACCEPTED_LICENSES)[number];

const GRID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export interface PuzzleFileData {
  slug: string;
  version: number;
  title: string;
  description?: string | undefined;
  difficulty: number;
  tags: string[];
  author: string;
  license: License;
  licenseUrl?: string | undefined;
  sourceUrl?: string | undefined;
  attribution?: string | undefined;
  /** "#RRGGBB" in uppercase, the color number n being at index n - 1. */
  palette: string[];
  /** One string per row, one character per cell. */
  rows: string[];
}

/** One string per row, in the alphabet of the grid codec (0 to 9 then a to z). */
export function encodeRows(
  cells: readonly number[],
  width: number,
  height: number,
): string[] {
  if (cells.length !== width * height) {
    throw new RangeError(
      `${cells.length} cells do not fill a grid of ${width}x${height}`,
    );
  }
  const rows: string[] = [];
  for (let y = 0; y < height; y += 1) {
    let row = '';
    for (let x = 0; x < width; x += 1) {
      const value = nth(cells, y * width + x);
      if (
        !Number.isInteger(value) ||
        value < 0 ||
        value >= GRID_ALPHABET.length
      ) {
        throw new RangeError(`The value ${value} cannot be written in a grid`);
      }
      row += GRID_ALPHABET.charAt(value);
    }
    rows.push(row);
  }
  return rows;
}

/**
 * The text of the file, laid out as Prettier lays out the files of the
 * catalogue (palette entries on one line each, one row per line), so that
 * `prettier --check` accepts it. Width, height, color count and hash are not
 * written: the loader computes them.
 */
export function formatPuzzleFile(file: PuzzleFileData): string {
  const fields: string[] = [
    `  "slug": ${JSON.stringify(file.slug)}`,
    `  "version": ${file.version}`,
    `  "title": ${JSON.stringify(file.title)}`,
  ];
  if (file.description !== undefined) {
    fields.push(`  "description": ${JSON.stringify(file.description)}`);
  }
  fields.push(
    `  "difficulty": ${file.difficulty}`,
    `  "tags": [${file.tags.map((tag) => JSON.stringify(tag)).join(', ')}]`,
    `  "author": ${JSON.stringify(file.author)}`,
    `  "license": ${JSON.stringify(file.license)}`,
  );
  if (file.licenseUrl !== undefined) {
    fields.push(`  "licenseUrl": ${JSON.stringify(file.licenseUrl)}`);
  }
  if (file.sourceUrl !== undefined) {
    fields.push(`  "sourceUrl": ${JSON.stringify(file.sourceUrl)}`);
  }
  if (file.attribution !== undefined) {
    fields.push(`  "attribution": ${JSON.stringify(file.attribution)}`);
  }
  const palette = file.palette.map(
    (hex, index) =>
      `    { "number": ${index + 1}, "hex": ${JSON.stringify(hex)} }`,
  );
  fields.push(`  "palette": [\n${palette.join(',\n')}\n  ]`);
  const rows = file.rows.map((row) => `    ${JSON.stringify(row)}`);
  fields.push(`  "rows": [\n${rows.join(',\n')}\n  ]`);
  return `{\n${fields.join(',\n')}\n}\n`;
}

import { createHash } from 'node:crypto';
import { decodeGrid } from '../../common/grid-codec.js';
import type { PuzzleFile } from './puzzle-file.schema.js';

export interface CompiledColor {
  number: number;
  hex: string;
  label: string | null;
}

/** A puzzle file with every computed field filled in, ready to be stored. */
export interface CompiledPuzzle {
  slug: string;
  version: number;
  title: string;
  description: string | null;
  tags: string[];
  difficulty: number;
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  targetGrid: string;
  contentHash: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string | null;
  attribution: string | null;
  palette: CompiledColor[];
}

/**
 * SHA-256 of "{width}x{height}|{n:HEX,...sorted by n}|{grid}" (specification 6.3).
 * ASSUMPTION: HEX is written as stored, with its leading "#".
 * Only the playable content is hashed: metadata is not part of the identity.
 */
export function computeContentHash(
  width: number,
  height: number,
  palette: readonly CompiledColor[],
  grid: string,
): string {
  const colors = [...palette]
    .sort((a, b) => a.number - b.number)
    .map((color) => `${color.number}:${color.hex}`)
    .join(',');
  return createHash('sha256')
    .update(`${width}x${height}|${colors}|${grid}`)
    .digest('hex');
}

/** The input is already validated by puzzleFileSchema: rows are rectangular. */
export function compilePuzzle(file: PuzzleFile): CompiledPuzzle {
  const targetGrid = file.rows.join('');
  const height = file.rows.length;
  const width = targetGrid.length / height;
  const palette = file.palette
    .map((color) => ({
      number: color.number,
      hex: color.hex,
      label: color.label ?? null,
    }))
    .sort((a, b) => a.number - b.number);

  return {
    slug: file.slug,
    version: file.version,
    title: file.title,
    description: file.description ?? null,
    tags: file.tags,
    difficulty: file.difficulty,
    width,
    height,
    colorCount: palette.length,
    paintableCells: decodeGrid(targetGrid).filter((cell) => cell !== 0).length,
    targetGrid,
    contentHash: computeContentHash(width, height, palette, targetGrid),
    author: file.author,
    license: file.license,
    licenseUrl: file.licenseUrl ?? null,
    sourceUrl: file.sourceUrl ?? null,
    attribution: file.attribution ?? null,
    palette,
  };
}

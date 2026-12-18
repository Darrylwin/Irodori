import type { Prisma } from '@prisma/client';
import type { PuzzleDto } from '../../protocol/dto.js';

export type PuzzleWithPalette = Prisma.PuzzleGetPayload<{
  include: { colors: true };
}>;

/**
 * Public shape of a puzzle. Internal fields (content hash, status, dates) are
 * left out on purpose. The palette keeps the order of the rows it receives:
 * the query is the one that sorts it.
 */
export function toPuzzleDto(puzzle: PuzzleWithPalette): PuzzleDto {
  return {
    id: puzzle.id,
    slug: puzzle.slug,
    version: puzzle.version,
    title: puzzle.title,
    description: puzzle.description,
    tags: Array.from(puzzle.tags),
    difficulty: puzzle.difficulty,
    width: puzzle.width,
    height: puzzle.height,
    colorCount: puzzle.colorCount,
    paintableCells: puzzle.paintableCells,
    palette: puzzle.colors.map((color) => ({
      number: color.number,
      hex: color.hex,
      label: color.label,
    })),
    targetGrid: puzzle.targetGrid,
    author: puzzle.author,
    license: puzzle.license,
    licenseUrl: puzzle.licenseUrl,
    sourceUrl: puzzle.sourceUrl,
    attribution: puzzle.attribution,
  };
}

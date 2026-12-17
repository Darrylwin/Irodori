import { z } from 'zod';
import { decodeGrid } from '../../common/grid-codec.js';

export const ACCEPTED_LICENSES = [
  'CC0-1.0',
  'PUBLIC-DOMAIN',
  'ORIGINAL',
  'CC-BY-4.0',
] as const;

const MIN_DIMENSION = 8;
const MAX_DIMENSION = 128;
const ROW_PATTERN = /^[0-9a-z]+$/;
const HTTP_URL_PATTERN = /^https?:\/\/\S+$/;

interface Issue {
  path: (string | number)[];
  message: string;
}

const paletteColorSchema = z.strictObject({
  number: z.number().int().min(1).max(35),
  hex: z.string().regex(/^#[0-9A-F]{6}$/, 'must be #RRGGBB in uppercase'),
  label: z.string().min(1).max(40).optional(),
});

const httpUrl = z
  .string()
  .max(500)
  .regex(HTTP_URL_PATTERN, 'must be an http(s) url');

/**
 * Format of content/puzzles/*.json.
 * width, height, colorCount, paintableCells, contentHash and targetGrid are
 * computed by the compiler and must never be written by hand (strict object).
 */
export const puzzleFileSchema = z
  .strictObject({
    slug: z
      .string()
      .max(64)
      .regex(
        /^[a-z0-9]+(-[a-z0-9]+)*$/,
        'must be lowercase words joined by dashes',
      ),
    version: z.number().int().min(1),
    title: z.string().min(1).max(80),
    description: z.string().min(1).max(280).optional(),
    difficulty: z.number().int().min(1).max(5),
    tags: z.array(z.string().min(1).max(32)).max(10).default([]),
    author: z.string().min(1).max(120),
    license: z.enum(ACCEPTED_LICENSES),
    licenseUrl: httpUrl.optional(),
    sourceUrl: httpUrl.optional(),
    attribution: z.string().min(1).max(300).optional(),
    palette: z.array(paletteColorSchema).min(1).max(35),
    rows: z.array(z.string()).min(MIN_DIMENSION).max(MAX_DIMENSION),
  })
  .superRefine((file, ctx) => {
    const issues = [
      ...paletteIssues(file.palette),
      ...rowIssues(file.rows, file.palette.length),
      ...licenseIssues(file.license, file.attribution),
    ];
    for (const issue of issues) {
      ctx.addIssue({ code: 'custom', ...issue });
    }
  });

export type PuzzleFile = z.infer<typeof puzzleFileSchema>;

function paletteIssues(palette: PuzzleFile['palette']): Issue[] {
  const issues: Issue[] = [];
  const numbers = palette.map((color) => color.number).sort((a, b) => a - b);
  if (numbers.some((number, index) => number !== index + 1)) {
    issues.push({
      path: ['palette'],
      message: 'numbers must be contiguous from 1 to K',
    });
  }
  if (new Set(palette.map((color) => color.hex)).size !== palette.length) {
    issues.push({
      path: ['palette'],
      message: 'two colors share the same hex value',
    });
  }
  return issues;
}

function rowIssues(rows: readonly string[], colorCount: number): Issue[] {
  const issues: Issue[] = [];
  const width = rows[0]?.length ?? 0;
  if (width < MIN_DIMENSION || width > MAX_DIMENSION) {
    issues.push({
      path: ['rows'],
      message: `width must be between ${MIN_DIMENSION} and ${MAX_DIMENSION}`,
    });
  }

  let paintable = 0;
  rows.forEach((row, index) => {
    if (row.length !== width) {
      issues.push({
        path: ['rows', index],
        message: `row length must be ${width}`,
      });
      return;
    }
    if (!ROW_PATTERN.test(row)) {
      issues.push({
        path: ['rows', index],
        message: 'only characters 0-9 and a-z are allowed',
      });
      return;
    }
    const cells = decodeGrid(row);
    if (cells.some((cell) => cell > colorCount)) {
      issues.push({
        path: ['rows', index],
        message: `a cell uses a color number above the palette size (${colorCount})`,
      });
    }
    paintable += cells.filter((cell) => cell !== 0).length;
  });

  if (issues.length === 0 && paintable === 0) {
    issues.push({
      path: ['rows'],
      message: 'the puzzle has no paintable cell',
    });
  }
  return issues;
}

function licenseIssues(
  license: string,
  attribution: string | undefined,
): Issue[] {
  if (license === 'CC-BY-4.0' && attribution === undefined) {
    return [
      { path: ['attribution'], message: 'required by the CC-BY-4.0 license' },
    ];
  }
  return [];
}

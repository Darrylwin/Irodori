import { createHash } from 'node:crypto';
import { compilePuzzle } from './puzzle-compiler.js';
import { puzzleFileSchema } from './puzzle-file.schema.js';

const base = {
  slug: 'disque-test',
  version: 1,
  title: 'Disque d’essai',
  difficulty: 1,
  author: 'Projet',
  license: 'ORIGINAL',
  palette: [
    { number: 1, hex: '#E63946', label: 'Rouge' },
    { number: 2, hex: '#F1FAEE', label: 'Crème' },
    { number: 3, hex: '#1D3557', label: 'Bleu nuit' },
  ],
  rows: [
    '00111100',
    '01222210',
    '12233221',
    '12333321',
    '12333321',
    '12233221',
    '01222210',
    '00111100',
  ],
};

const parse = (overrides: Record<string, unknown>) =>
  puzzleFileSchema.safeParse({ ...base, ...overrides });

describe('puzzleFileSchema', () => {
  it('accepts a valid file and defaults the tags', () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(result.success && result.data.tags).toEqual([]);
  });

  it('refuses a computed field written by hand', () => {
    expect(parse({ width: 8 }).success).toBe(false);
  });

  it('refuses a palette that is not numbered from 1 to K without gap', () => {
    const palette = [
      { number: 1, hex: '#E63946' },
      { number: 3, hex: '#F1FAEE' },
    ];
    expect(
      parse({
        palette,
        rows: base.rows.map((row) => row.replace(/[23]/g, '1')),
      }).success,
    ).toBe(false);
  });

  it('refuses two colors with the same hex value', () => {
    const palette = [
      { number: 1, hex: '#E63946' },
      { number: 2, hex: '#E63946' },
      { number: 3, hex: '#1D3557' },
    ];
    expect(parse({ palette }).success).toBe(false);
  });

  it('refuses a lowercase hex value', () => {
    const palette = [
      { number: 1, hex: '#e63946' },
      { number: 2, hex: '#F1FAEE' },
      { number: 3, hex: '#1D3557' },
    ];
    expect(parse({ palette }).success).toBe(false);
  });

  it('refuses rows of different lengths', () => {
    expect(parse({ rows: [...base.rows.slice(0, 7), '0011110'] }).success).toBe(
      false,
    );
  });

  it('refuses a cell above the palette size', () => {
    expect(
      parse({ rows: [...base.rows.slice(0, 7), '00411100'] }).success,
    ).toBe(false);
  });

  it('refuses a character outside the alphabet', () => {
    expect(
      parse({ rows: [...base.rows.slice(0, 7), '0011110A'] }).success,
    ).toBe(false);
  });

  it('refuses a puzzle with no paintable cell', () => {
    expect(
      parse({ rows: Array.from({ length: 8 }, () => '00000000') }).success,
    ).toBe(false);
  });

  it('refuses a grid smaller than 8 rows', () => {
    expect(parse({ rows: base.rows.slice(0, 7) }).success).toBe(false);
  });

  it('refuses an unknown license', () => {
    expect(parse({ license: 'WTFPL' }).success).toBe(false);
  });

  it('requires an attribution for CC-BY-4.0', () => {
    expect(parse({ license: 'CC-BY-4.0' }).success).toBe(false);
    expect(
      parse({ license: 'CC-BY-4.0', attribution: 'Jane Doe' }).success,
    ).toBe(true);
  });
});

describe('compilePuzzle', () => {
  const compile = (overrides: Record<string, unknown> = {}) =>
    compilePuzzle(puzzleFileSchema.parse({ ...base, ...overrides }));

  it('computes the derived fields', () => {
    const puzzle = compile();
    expect(puzzle.width).toBe(8);
    expect(puzzle.height).toBe(8);
    expect(puzzle.colorCount).toBe(3);
    expect(puzzle.paintableCells).toBe(52);
    expect(puzzle.targetGrid).toBe(base.rows.join(''));
  });

  it('hashes the canonical content', () => {
    const expected = createHash('sha256')
      .update(`8x8|1:#E63946,2:#F1FAEE,3:#1D3557|${base.rows.join('')}`)
      .digest('hex');
    expect(compile().contentHash).toBe(expected);
  });

  it('gives the same hash whatever the order of the palette in the file', () => {
    expect(compile({ palette: [...base.palette].reverse() }).contentHash).toBe(
      compile().contentHash,
    );
  });

  it('changes the hash when a color changes', () => {
    const palette = base.palette.map((color) =>
      color.number === 1 ? { ...color, hex: '#E63947' } : color,
    );
    expect(compile({ palette }).contentHash).not.toBe(compile().contentHash);
  });

  it('does not hash the metadata', () => {
    expect(compile({ title: 'Autre titre' }).contentHash).toBe(
      compile().contentHash,
    );
  });

  it('turns missing optional fields into null', () => {
    const puzzle = compile();
    expect(puzzle.description).toBeNull();
    expect(puzzle.licenseUrl).toBeNull();
    expect(puzzle.sourceUrl).toBeNull();
    expect(puzzle.attribution).toBeNull();
  });
});

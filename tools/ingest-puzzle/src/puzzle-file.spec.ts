import { describe, expect, it } from 'vitest';
import { encodeRows, formatPuzzleFile } from './puzzle-file.js';

describe('encodeRows', () => {
  it('writes one character per cell, row by row', () => {
    expect(encodeRows([0, 1, 10, 35, 2, 2, 2, 2], 4, 2)).toEqual([
      '01az',
      '2222',
    ]);
  });

  it('refuses a grid of the wrong size and a value outside the alphabet', () => {
    expect(() => encodeRows([1, 2, 3], 2, 2)).toThrow(RangeError);
    expect(() => encodeRows([36], 1, 1)).toThrow(RangeError);
  });
});

describe('formatPuzzleFile', () => {
  const base = {
    slug: 'mini',
    version: 1,
    title: 'Mini',
    difficulty: 1,
    tags: ['a', 'b'],
    author: 'Me',
    license: 'ORIGINAL' as const,
    palette: ['#FF0000', '#00FF00'],
    rows: ['0112', '1221'],
  };

  it('lays the file out like the files of the catalogue', () => {
    expect(formatPuzzleFile(base)).toBe(
      [
        '{',
        '  "slug": "mini",',
        '  "version": 1,',
        '  "title": "Mini",',
        '  "difficulty": 1,',
        '  "tags": ["a", "b"],',
        '  "author": "Me",',
        '  "license": "ORIGINAL",',
        '  "palette": [',
        '    { "number": 1, "hex": "#FF0000" },',
        '    { "number": 2, "hex": "#00FF00" }',
        '  ],',
        '  "rows": [',
        '    "0112",',
        '    "1221"',
        '  ]',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('writes the optional fields in the order of the catalogue', () => {
    const text = formatPuzzleFile({
      ...base,
      description: 'Un "petit" puzzle',
      license: 'CC-BY-4.0',
      licenseUrl: 'https://example.org/license',
      sourceUrl: 'https://example.org/source',
      attribution: 'Jane Doe',
    });
    const keys = Array.from(text.matchAll(/^ {2}"(\w+)":/gm), (m) => m[1]);
    expect(keys).toEqual([
      'slug',
      'version',
      'title',
      'description',
      'difficulty',
      'tags',
      'author',
      'license',
      'licenseUrl',
      'sourceUrl',
      'attribution',
      'palette',
      'rows',
    ]);
    expect(text).toContain('"description": "Un \\"petit\\" puzzle"');
  });

  it('is valid JSON', () => {
    expect(() => JSON.parse(formatPuzzleFile(base))).not.toThrow();
  });
});

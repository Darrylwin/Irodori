import { type PuzzleWithPalette, toPuzzleDto } from './puzzle.mapper.js';

function row(overrides: Partial<PuzzleWithPalette> = {}): PuzzleWithPalette {
  return {
    id: '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00',
    slug: 'disque-test',
    version: 1,
    title: 'Disque',
    description: 'Un disque',
    tags: ['test', 'forme'],
    difficulty: 1,
    width: 8,
    height: 8,
    colorCount: 2,
    paintableCells: 64,
    targetGrid: '1'.repeat(64),
    contentHash: 'a'.repeat(64),
    author: 'Projet Irodori',
    license: 'ORIGINAL',
    licenseUrl: null,
    sourceUrl: null,
    attribution: null,
    status: 'PUBLISHED',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    publishedAt: new Date('2026-01-02T00:00:00Z'),
    retiredAt: null,
    colors: [
      {
        puzzleId: '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00',
        number: 1,
        hex: '#E63946',
        label: 'Rouge',
      },
      {
        puzzleId: '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00',
        number: 2,
        hex: '#F1FAEE',
        label: null,
      },
    ],
    ...overrides,
  };
}

describe('toPuzzleDto', () => {
  it('maps the public fields and the palette', () => {
    expect(toPuzzleDto(row())).toEqual({
      id: '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00',
      slug: 'disque-test',
      version: 1,
      title: 'Disque',
      description: 'Un disque',
      tags: ['test', 'forme'],
      difficulty: 1,
      width: 8,
      height: 8,
      colorCount: 2,
      paintableCells: 64,
      palette: [
        { number: 1, hex: '#E63946', label: 'Rouge' },
        { number: 2, hex: '#F1FAEE', label: null },
      ],
      targetGrid: '1'.repeat(64),
      author: 'Projet Irodori',
      license: 'ORIGINAL',
      licenseUrl: null,
      sourceUrl: null,
      attribution: null,
    });
  });

  it('never exposes the internal fields', () => {
    const dto = toPuzzleDto(row());
    for (const field of [
      'contentHash',
      'status',
      'createdAt',
      'publishedAt',
      'retiredAt',
    ]) {
      expect(dto).not.toHaveProperty(field);
    }
    expect(dto.palette[0]).not.toHaveProperty('puzzleId');
  });

  it('keeps the optional fields that are set', () => {
    const dto = toPuzzleDto(
      row({
        description: null,
        license: 'CC-BY-4.0',
        licenseUrl: 'https://example.test/license',
        sourceUrl: 'https://example.test/source',
        attribution: 'Jane Doe',
      }),
    );
    expect(dto).toMatchObject({
      description: null,
      license: 'CC-BY-4.0',
      licenseUrl: 'https://example.test/license',
      sourceUrl: 'https://example.test/source',
      attribution: 'Jane Doe',
    });
  });

  it('does not share the tags array with the row', () => {
    const source = row();
    const dto = toPuzzleDto(source);
    dto.tags.push('changed');
    expect(source.tags).toEqual(['test', 'forme']);
  });
});

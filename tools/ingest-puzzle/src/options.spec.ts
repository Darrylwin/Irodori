import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseOptions, UsageError } from './options.js';

const OUT_DIR = join('some', 'dir');
const base = [
  'image.png',
  '--slug',
  'mon-puzzle',
  '--title',
  'Mon puzzle',
  '--author',
  'Moi',
  '--license',
  'ORIGINAL',
];

const parse = (...extra: string[]) =>
  parseOptions([...base, ...extra], OUT_DIR);

describe('parseOptions', () => {
  it('applies the defaults', () => {
    expect(parse()).toMatchObject({
      input: 'image.png',
      slug: 'mon-puzzle',
      version: 1,
      width: 48,
      height: 48,
      colors: 12,
      kernel: 'lanczos3',
      maskTransparent: false,
      force: false,
      tags: [],
      out: join(OUT_DIR, 'mon-puzzle.json'),
    });
  });

  it('reads the optional values', () => {
    expect(
      parse(
        '--width',
        '64',
        '--height',
        '32',
        '--colors',
        '16',
        '--kernel',
        'nearest',
        '--mask-transparent',
        '--tags',
        'animal, mer',
        '--force',
      ),
    ).toMatchObject({
      width: 64,
      height: 32,
      colors: 16,
      kernel: 'nearest',
      maskTransparent: true,
      tags: ['animal', 'mer'],
      force: true,
    });
  });

  it.each([
    [['--width', '7'], /--width/],
    [['--colors', '17'], /--colors/],
    [['--colors', 'many'], /--colors/],
    [['--kernel', 'cubic'], /--kernel/],
    [['--tags', 'a,b,c,d,e,f,g,h,i,j,k'], /--tags/],
    [['--unknown'], /unknown/i],
  ])('refuses %j', (extra, message) => {
    expect(() => parse(...extra)).toThrow(UsageError);
    expect(() => parse(...extra)).toThrow(message);
  });

  it('refuses a slug that the catalogue would refuse', () => {
    expect(() =>
      parseOptions(
        [
          'image.png',
          '--slug',
          'Mon Puzzle',
          '--title',
          'T',
          '--author',
          'A',
          '--license',
          'ORIGINAL',
        ],
        OUT_DIR,
      ),
    ).toThrow(/--slug/);
  });

  it('requires an image, a title and a known license', () => {
    expect(() => parseOptions([], OUT_DIR)).toThrow(/exactly one image/);
    expect(() =>
      parseOptions(
        ['i.png', '--slug', 'a', '--author', 'A', '--license', 'ORIGINAL'],
        OUT_DIR,
      ),
    ).toThrow(/--title/);
    expect(() =>
      parseOptions(
        [
          'i.png',
          '--slug',
          'a',
          '--title',
          'T',
          '--author',
          'A',
          '--license',
          'WTFPL',
        ],
        OUT_DIR,
      ),
    ).toThrow(/--license/);
  });

  it('applies the license rules: attribution for CC-BY, a source unless ORIGINAL', () => {
    const copy = (license: string, ...extra: string[]) =>
      parseOptions(
        [
          'i.png',
          '--slug',
          'a',
          '--title',
          'T',
          '--author',
          'A',
          '--license',
          license,
          ...extra,
        ],
        OUT_DIR,
      );
    expect(() => copy('CC0-1.0')).toThrow(/--source-url/);
    expect(() =>
      copy('CC-BY-4.0', '--source-url', 'https://example.org/a'),
    ).toThrow(/--attribution/);
    expect(
      copy(
        'CC-BY-4.0',
        '--source-url',
        'https://example.org/a',
        '--attribution',
        'Jane',
      ),
    ).toMatchObject({ license: 'CC-BY-4.0', attribution: 'Jane' });
    expect(() => copy('ORIGINAL', '--license-url', 'not a url')).toThrow(
      /http/,
    );
  });
});

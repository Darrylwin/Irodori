import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PuzzleContentError } from './puzzle-content-error.js';
import { loadPuzzles } from './puzzle-loader.js';

const disk = {
  slug: 'disque-test',
  version: 1,
  title: 'Disque',
  difficulty: 1,
  author: 'Projet',
  license: 'ORIGINAL',
  palette: [
    { number: 1, hex: '#E63946' },
    { number: 2, hex: '#F1FAEE' },
    { number: 3, hex: '#1D3557' },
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

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'irodori-puzzles-'));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const write = (name: string, content: unknown) =>
  writeFile(
    join(directory, name),
    typeof content === 'string' ? content : JSON.stringify(content),
  );

describe('loadPuzzles', () => {
  it('loads the json files in name order and ignores the others', async () => {
    await write('b.json', {
      ...disk,
      slug: 'puzzle-b',
      rows: [...disk.rows.slice(0, 3), '12333121', ...disk.rows.slice(4)],
    });
    await write('a.json', disk);
    await write('LICENSES.md', '# not a puzzle');

    const puzzles = await loadPuzzles(directory);
    expect(puzzles.map((puzzle) => puzzle.slug)).toEqual([
      'disque-test',
      'puzzle-b',
    ]);
  });

  it('names the file and the field of an invalid puzzle', async () => {
    await write('broken.json', { ...disk, difficulty: 9 });
    const error = await loadPuzzles(directory).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(PuzzleContentError);
    expect(String(error)).toMatch(/broken\.json/);
    expect(String(error)).toMatch(/difficulty/);
  });

  it('names the file whose json cannot be read', async () => {
    await write('garbled.json', '{ not json');
    await expect(loadPuzzles(directory)).rejects.toThrow(/garbled\.json/);
  });

  it('refuses two files with the same slug and version', async () => {
    await write('a.json', disk);
    await write('b.json', {
      ...disk,
      rows: [...disk.rows.slice(0, 3), '12333121', ...disk.rows.slice(4)],
    });
    await expect(loadPuzzles(directory)).rejects.toThrow(/disque-test@1/);
  });

  it('refuses two puzzles with the same content', async () => {
    await write('a.json', disk);
    await write('b.json', { ...disk, slug: 'disque-bis' });
    await expect(loadPuzzles(directory)).rejects.toThrow(/same content/);
  });
});

describe('shipped catalogue', () => {
  it('is valid', async () => {
    const puzzles = await loadPuzzles(
      join(import.meta.dirname, '..', '..', '..', 'content', 'puzzles'),
    );
    expect(puzzles.map((puzzle) => puzzle.slug)).toEqual(
      expect.arrayContaining(['disque-test', 'coeur-simple']),
    );
  });
});

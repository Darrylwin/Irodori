import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type CompiledPuzzle, compilePuzzle } from './puzzle-compiler.js';
import { PuzzleContentError } from './puzzle-content-error.js';
import { puzzleFileSchema } from './puzzle-file.schema.js';

/** Reads, validates and compiles every *.json file of a directory, in name order. */
export async function loadPuzzles(
  directory: string,
): Promise<CompiledPuzzle[]> {
  const names = (await readdir(directory))
    .filter((name) => name.endsWith('.json'))
    .sort();
  const puzzles: CompiledPuzzle[] = [];
  for (const name of names) {
    puzzles.push(await loadOne(join(directory, name), name));
  }
  assertNoDuplicates(puzzles);
  return puzzles;
}

async function loadOne(path: string, name: string): Promise<CompiledPuzzle> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path, 'utf8'));
  } catch (err) {
    throw new PuzzleContentError(`${name}: not a readable JSON file`, {
      cause: err,
    });
  }

  const parsed = puzzleFileSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new PuzzleContentError(
      `${name}: invalid puzzle file\n${lines.join('\n')}`,
    );
  }
  return compilePuzzle(parsed.data);
}

function assertNoDuplicates(puzzles: readonly CompiledPuzzle[]): void {
  const identities = new Set<string>();
  const hashes = new Map<string, string>();
  for (const puzzle of puzzles) {
    const identity = `${puzzle.slug}@${puzzle.version}`;
    if (identities.has(identity)) {
      throw new PuzzleContentError(
        `${identity} is defined by more than one file`,
      );
    }
    identities.add(identity);

    const sameContent = hashes.get(puzzle.contentHash);
    if (sameContent !== undefined) {
      throw new PuzzleContentError(
        `${identity} has the same content as ${sameContent}`,
      );
    }
    hashes.set(puzzle.contentHash, identity);
  }
}

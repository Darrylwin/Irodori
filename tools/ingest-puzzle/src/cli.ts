import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { difficultyOf } from './difficulty.js';
import { parseOptions, UsageError, USAGE } from './options.js';
import { buildGrid, loadImage } from './pipeline.js';
import { encodeRows, formatPuzzleFile } from './puzzle-file.js';

const DEFAULT_OUT_DIR = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'apps',
  'api',
  'content',
  'puzzles',
);
const ISOLATED_WARNING_SHARE = 0.01;

function isFileExists(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

async function run(argv: readonly string[]): Promise<void> {
  if (argv.includes('--help')) {
    console.log(USAGE);
    return;
  }
  const options = parseOptions(argv, DEFAULT_OUT_DIR);
  const image = await loadImage(options.input, options);
  const grid = buildGrid(image, options.colors);
  const difficulty = difficultyOf(
    grid.stats.paintableCells,
    grid.palette.length,
  );

  const text = formatPuzzleFile({
    slug: options.slug,
    version: options.version,
    title: options.title,
    description: options.description,
    difficulty,
    tags: options.tags,
    author: options.author,
    license: options.license,
    licenseUrl: options.licenseUrl,
    sourceUrl: options.sourceUrl,
    attribution: options.attribution,
    palette: grid.palette,
    rows: encodeRows(grid.cells, grid.width, grid.height),
  });
  try {
    await writeFile(options.out, text, {
      encoding: 'utf8',
      flag: options.force ? 'w' : 'wx',
    });
  } catch (error) {
    if (isFileExists(error)) {
      throw new UsageError(
        `${options.out} already exists: use --force to replace it`,
      );
    }
    throw error;
  }

  const { stats } = grid;
  console.log(`Puzzle written to ${options.out}`);
  console.log(`  size            ${grid.width}x${grid.height}`);
  console.log(`  paintable       ${stats.paintableCells} cells`);
  console.log(`  colors          ${grid.palette.length}`);
  console.log(`  difficulty      ${difficulty}`);
  console.log(`  regions         ${stats.regions}`);
  console.log(
    `  isolated cells  ${stats.isolatedCells} (${(stats.isolatedShare * 100).toFixed(2)} %)`,
  );
  if (stats.isolatedShare > ISOLATED_WARNING_SHARE) {
    console.warn(
      'WARNING: more than 1 % of the cells are isolated. Try fewer colors, a simpler image or --kernel nearest.',
    );
  }
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`Error: ${error.message}\n\n${USAGE}`);
    process.exitCode = 2;
  } else {
    console.error(error);
    process.exitCode = 1;
  }
}

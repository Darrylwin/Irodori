import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { ACCEPTED_LICENSES, type License } from './puzzle-file.js';
import type { Kernel } from './pipeline.js';

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export interface Options {
  input: string;
  slug: string;
  title: string;
  description: string | undefined;
  author: string;
  license: License;
  licenseUrl: string | undefined;
  sourceUrl: string | undefined;
  attribution: string | undefined;
  tags: string[];
  version: number;
  width: number;
  height: number;
  colors: number;
  kernel: Kernel;
  maskTransparent: boolean;
  out: string;
  force: boolean;
}

export const USAGE = [
  'Usage: just ingest-puzzle <image> --slug <slug> --title <title> --author <author> --license <license> [options]',
  '',
  'Required:',
  '  --slug <slug>            lowercase words joined by dashes',
  '  --title <title>          1 to 80 characters',
  '  --author <author>        1 to 120 characters',
  `  --license <license>      ${ACCEPTED_LICENSES.join(', ')}`,
  '',
  'Required by the license:',
  '  --source-url <url>       any license but ORIGINAL',
  '  --attribution <text>     CC-BY-4.0',
  '',
  'Optional:',
  '  --description <text>     up to 280 characters',
  '  --tags <a,b>             up to 10 tags of up to 32 characters',
  '  --license-url <url>',
  '  --version <n>            default 1',
  '  --width <n>, --height <n>  8 to 128, default 48',
  '  --colors <n>             2 to 16, default 12',
  '  --kernel <name>          lanczos3 (default) or nearest (pixel art)',
  '  --mask-transparent       transparent pixels cannot be painted',
  '  --out <file>             default apps/api/content/puzzles/<slug>.json',
  '  --force                  replace an existing file',
  '  --help',
  '',
  'A relative image path is resolved from tools/ingest-puzzle: give an absolute path.',
].join('\n');

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HTTP_URL = /^https?:\/\/\S+$/;
const KERNELS: readonly Kernel[] = ['lanczos3', 'nearest'];
const MAX_TAGS = 10;

function integer(
  name: string,
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) throw new UsageError(`--${name} must be an integer`);
  const value = Number(raw);
  if (value < min || value > max) {
    throw new UsageError(`--${name} must be between ${min} and ${max}`);
  }
  return value;
}

function required(name: string, raw: string | undefined, max: number): string {
  const value = raw?.trim() ?? '';
  if (value === '') throw new UsageError(`--${name} is required`);
  if (value.length > max) {
    throw new UsageError(`--${name} must not exceed ${max} characters`);
  }
  return value;
}

function optionalText(
  name: string,
  raw: string | undefined,
  max: number,
): string | undefined {
  if (raw === undefined) return undefined;
  return required(name, raw, max);
}

function optionalUrl(
  name: string,
  raw: string | undefined,
): string | undefined {
  const value = optionalText(name, raw, 500);
  if (value !== undefined && !HTTP_URL.test(value)) {
    throw new UsageError(`--${name} must be an http(s) url`);
  }
  return value;
}

function readArguments(argv: readonly string[]) {
  try {
    return parseArgs({
      args: Array.from(argv),
      allowPositionals: true,
      strict: true,
      options: {
        slug: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        author: { type: 'string' },
        license: { type: 'string' },
        'license-url': { type: 'string' },
        'source-url': { type: 'string' },
        attribution: { type: 'string' },
        tags: { type: 'string' },
        version: { type: 'string' },
        width: { type: 'string' },
        height: { type: 'string' },
        colors: { type: 'string' },
        kernel: { type: 'string' },
        'mask-transparent': { type: 'boolean' },
        out: { type: 'string' },
        force: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** Validates the command line. Nothing is read from the disk here. */
export function parseOptions(argv: readonly string[], outDir: string): Options {
  const { values, positionals } = readArguments(argv);
  const [input] = positionals;
  if (positionals.length !== 1 || input === undefined) {
    throw new UsageError('Give exactly one image file');
  }

  const slug = required('slug', values.slug, 64);
  if (!SLUG.test(slug)) {
    throw new UsageError('--slug must be lowercase words joined by dashes');
  }
  const license = ACCEPTED_LICENSES.find(
    (accepted) => accepted === values.license,
  );
  if (license === undefined) {
    throw new UsageError(
      `--license must be one of ${ACCEPTED_LICENSES.join(', ')}`,
    );
  }
  const attribution = optionalText('attribution', values.attribution, 300);
  if (license === 'CC-BY-4.0' && attribution === undefined) {
    throw new UsageError('--attribution is required by the CC-BY-4.0 license');
  }
  const sourceUrl = optionalUrl('source-url', values['source-url']);
  if (license !== 'ORIGINAL' && sourceUrl === undefined) {
    throw new UsageError(
      '--source-url is required unless the license is ORIGINAL',
    );
  }

  const kernelName = values.kernel ?? 'lanczos3';
  const kernel = KERNELS.find((known) => known === kernelName);
  if (kernel === undefined) {
    throw new UsageError(`--kernel must be one of ${KERNELS.join(', ')}`);
  }

  const tags = (values.tags ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  if (tags.length > MAX_TAGS || tags.some((tag) => tag.length > 32)) {
    throw new UsageError(
      `--tags accepts up to ${MAX_TAGS} tags of up to 32 characters`,
    );
  }

  return {
    input,
    slug,
    title: required('title', values.title, 80),
    description: optionalText('description', values.description, 280),
    author: required('author', values.author, 120),
    license,
    licenseUrl: optionalUrl('license-url', values['license-url']),
    sourceUrl,
    attribution,
    tags,
    version: integer('version', values.version, 1, 1_000, 1),
    width: integer('width', values.width, 8, 128, 48),
    height: integer('height', values.height, 8, 128, 48),
    colors: integer('colors', values.colors, 2, 16, 12),
    kernel,
    maskTransparent: values['mask-transparent'] ?? false,
    out: values.out ?? join(outDir, `${slug}.json`),
    force: values.force ?? false,
  };
}

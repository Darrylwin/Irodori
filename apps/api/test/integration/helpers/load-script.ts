import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SCRIPTS_DIR = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'src',
  'infra',
  'redis',
  'scripts',
);

/** Redis has no `require`: every script is the shared prelude plus its own body. */
export function loadScript(name: string): string {
  const prelude = readFileSync(join(SCRIPTS_DIR, 'prelude.lua'), 'utf8');
  const body = readFileSync(join(SCRIPTS_DIR, `${name}.lua`), 'utf8');
  return `${prelude}\n${body}`;
}

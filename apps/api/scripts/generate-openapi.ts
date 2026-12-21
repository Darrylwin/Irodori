import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildOpenApiDocument } from '../src/protocol/openapi.js';

const target = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'contracts',
  'openapi.json',
);

await writeFile(
  target,
  `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`,
  'utf8',
);
console.log(`Wrote ${target}`);

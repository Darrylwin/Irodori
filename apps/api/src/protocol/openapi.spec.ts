import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOpenApiDocument } from './openapi.js';

const committedPath = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'contracts',
  'openapi.json',
);

describe('OpenAPI document', () => {
  it('is the one that is committed: run `just api-openapi` after changing a route or a schema', () => {
    const committed: unknown = JSON.parse(readFileSync(committedPath, 'utf8'));
    // The round trip drops the undefined values, as writing the file does.
    const generated: unknown = JSON.parse(
      JSON.stringify(buildOpenApiDocument()),
    );
    expect(generated).toEqual(committed);
  });

  it('describes the routes of the REST API', () => {
    const document = buildOpenApiDocument();
    const paths = Object.keys(document.paths ?? {});
    for (const path of [
      '/health',
      '/v1/auth/guest',
      '/v1/puzzles/{id}',
      '/v1/rooms',
      '/v1/rooms/{id}/result',
      '/v1/rooms/{id}/timelapse',
      '/v1/invites/{token}/accept',
    ]) {
      expect(paths).toContain(path);
    }
  });
});

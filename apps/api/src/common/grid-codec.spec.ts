import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { decodeGrid, encodeGrid, GridCodecError } from './grid-codec.js';

const fixtureSchema = z.object({
  valid: z.array(
    z.object({
      name: z.string(),
      width: z.number().int(),
      height: z.number().int(),
      values: z.array(z.number().int()),
      text: z.string(),
    }),
  ),
  invalidTexts: z.array(z.string()),
});

// Shared with the Dart client: both sides must agree on these exact cases.
const fixtures = fixtureSchema.parse(
  JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        '..',
        '..',
        '..',
        '..',
        'contracts',
        'fixtures',
        'grid-codec.json',
      ),
      'utf8',
    ),
  ),
);

describe('grid codec', () => {
  it.each(fixtures.valid)(
    'fixture "$name" has a text of width * height characters',
    (fixture) => {
      expect(fixture.text).toHaveLength(fixture.width * fixture.height);
      expect(fixture.values).toHaveLength(fixture.width * fixture.height);
    },
  );

  it.each(fixtures.valid)('encodes fixture "$name"', (fixture) => {
    expect(encodeGrid(fixture.values)).toBe(fixture.text);
  });

  it.each(fixtures.valid)('decodes fixture "$name"', (fixture) => {
    expect(Array.from(decodeGrid(fixture.text))).toEqual(fixture.values);
  });

  it.each(fixtures.invalidTexts)('refuses to decode %j', (text) => {
    expect(() => decodeGrid(text)).toThrow(GridCodecError);
  });

  it.each([[36], [-1], [1.5], [Number.NaN]])(
    'refuses to encode the value %s',
    (value) => {
      expect(() => encodeGrid([value])).toThrow(GridCodecError);
    },
  );

  it('round trips every value of the alphabet', () => {
    const values = Array.from({ length: 36 }, (_, value) => value);
    expect(Array.from(decodeGrid(encodeGrid(values)))).toEqual(values);
  });
});

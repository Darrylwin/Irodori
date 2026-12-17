/**
 * Grid codec : one character per cell, row by row,
 * index = y * width + x. The same codec exists in Dart, both sides are checked
 * against contracts/fixtures/grid-codec.json.
 */
export const GRID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
export const MAX_CELL_VALUE = GRID_ALPHABET.length - 1;

const INVALID = 255;
const LOOKUP = new Uint8Array(128).fill(INVALID);
for (let value = 0; value < GRID_ALPHABET.length; value++) {
  LOOKUP[GRID_ALPHABET.charCodeAt(value)] = value;
}

export class GridCodecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GridCodecError';
  }
}

export function encodeGrid(cells: ArrayLike<number>): string {
  let text = '';
  for (let i = 0; i < cells.length; i++) {
    const value = cells[i];
    if (
      value === undefined ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_CELL_VALUE
    ) {
      throw new GridCodecError(
        `Cell ${i} has an invalid value: ${String(value)}`,
      );
    }
    text += GRID_ALPHABET.charAt(value);
  }
  return text;
}

export function decodeGrid(text: string): Uint8Array {
  const cells = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const value = code < LOOKUP.length ? LOOKUP[code] : undefined;
    if (value === undefined || value === INVALID) {
      throw new GridCodecError(`Invalid grid character at index ${i}`);
    }
    cells[i] = value;
  }
  return cells;
}

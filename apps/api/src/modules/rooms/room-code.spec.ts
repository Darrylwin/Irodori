import { ROOM_CODE_PATTERN } from '../../protocol/rooms.schemas.js';
import {
  generateRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from './room-code.js';

describe('generateRoomCode', () => {
  it('draws codes of 6 characters of the alphabet, matching the accepted pattern', () => {
    for (let n = 0; n < 500; n += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(code).toMatch(ROOM_CODE_PATTERN);
    }
  });

  it('has no ambiguous letter in its alphabet', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    for (const letter of ['I', 'L', 'O', 'U']) {
      expect(ROOM_CODE_ALPHABET).not.toContain(letter);
    }
  });

  it('does not repeat itself over a thousand draws', () => {
    const codes = new Set(
      Array.from({ length: 1000 }, () => generateRoomCode()),
    );
    expect(codes.size).toBe(1000);
  });
});

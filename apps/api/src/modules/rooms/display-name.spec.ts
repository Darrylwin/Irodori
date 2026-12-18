import { firstFreeSlot, resolveDisplayName } from './display-name.js';

const names = (...values: string[]) =>
  new Set(values.map((value) => value.toLowerCase()));

describe('resolveDisplayName', () => {
  it('keeps a free name as it is', () => {
    expect(resolveDisplayName('Alice', names('Bob'))).toBe('Alice');
  });

  it('suffixes a taken name, whatever its case', () => {
    expect(resolveDisplayName('alice', names('Alice'))).toBe('alice2');
  });

  it('goes on with 3, 4... while the names are taken', () => {
    expect(
      resolveDisplayName('Alice', names('Alice', 'Alice2', 'Alice3')),
    ).toBe('Alice4');
  });

  it('treats the name of the bot as taken, whatever its case', () => {
    expect(resolveDisplayName('Bot Irodori', names())).toBe('Bot Irodori2');
    expect(resolveDisplayName('bot IRODORI', names())).toBe('bot IRODORI2');
  });

  it('cuts the base first so that the total stays within 24 characters', () => {
    const base = 'x'.repeat(24);
    const result = resolveDisplayName(base, names(base));
    expect(result).toBe(`${'x'.repeat(23)}2`);
    expect(Array.from(result)).toHaveLength(24);
  });

  it('cuts by characters, not by UTF-16 units', () => {
    const base = '日'.repeat(24);
    const result = resolveDisplayName(base, names(base));
    expect(Array.from(result)).toHaveLength(24);
    expect(result.endsWith('2')).toBe(true);
  });

  it('never leaves a space before the suffix', () => {
    const base = `${'x'.repeat(22)} y`;
    expect(resolveDisplayName(base, names(base))).toBe(`${'x'.repeat(22)}2`);
  });
});

describe('firstFreeSlot', () => {
  it('starts at 0', () => {
    expect(firstFreeSlot([])).toBe(0);
  });

  it('fills the smallest hole', () => {
    expect(firstFreeSlot([0, 1, 3])).toBe(2);
    expect(firstFreeSlot([1, 2])).toBe(0);
  });

  it('refuses when all 16 slots are taken', () => {
    expect(() =>
      firstFreeSlot(Array.from({ length: 16 }, (_, slot) => slot)),
    ).toThrow(/No color slot/);
  });
});

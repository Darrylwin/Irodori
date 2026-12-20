import { roomKeys } from './room-keys.js';

describe('roomKeys', () => {
  const keys = roomKeys('abc');

  it('builds the keys of a room', () => {
    expect(keys.meta).toBe('room:{abc}:meta');
    expect(keys.grid).toBe('room:{abc}:grid');
    expect(keys.target).toBe('room:{abc}:target');
    expect(keys.cellSeq).toBe('room:{abc}:cellseq');
    expect(keys.events).toBe('room:{abc}:events');
    expect(keys.presence).toBe('room:{abc}:presence');
    expect(keys.absent).toBe('room:{abc}:absent');
  });

  it('builds the keys of a participant', () => {
    expect(keys.acts('p1')).toBe('room:{abc}:acts:p1');
    expect(keys.act('p1', 'g1')).toBe('room:{abc}:act:p1:g1');
    expect(keys.actPrefix('p1')).toBe('room:{abc}:act:p1:');
    expect(keys.last('p1')).toBe('room:{abc}:last:p1');
    expect(keys.op('p1', 'o1')).toBe('room:{abc}:op:p1:o1');
  });

  it('makes the gesture key the prefix followed by the action id', () => {
    expect(keys.act('p1', 'g1')).toBe(`${keys.actPrefix('p1')}g1`);
  });

  it('gives patterns that cover the keys of the participants and nothing else', () => {
    const prefixes = keys.participantPatterns().map((pattern) => {
      expect(pattern.endsWith('*')).toBe(true);
      return pattern.slice(0, -1);
    });
    for (const key of [
      keys.acts('p1'),
      keys.act('p1', 'g1'),
      keys.last('p1'),
      keys.op('p1', 'o1'),
    ]) {
      expect(prefixes.some((prefix) => key.startsWith(prefix))).toBe(true);
    }
    for (const key of [
      keys.meta,
      keys.grid,
      keys.target,
      keys.cellSeq,
      keys.events,
    ]) {
      expect(prefixes.some((prefix) => key.startsWith(prefix))).toBe(false);
    }
  });

  it('puts the room id between braces exactly once in every key', () => {
    const all = [
      keys.meta,
      keys.grid,
      keys.target,
      keys.cellSeq,
      keys.events,
      keys.presence,
      keys.absent,
      keys.acts('p1'),
      keys.act('p1', 'g1'),
      keys.last('p1'),
      keys.op('p1', 'o1'),
    ];
    for (const key of all) {
      expect(key.match(/\{abc\}/g)).toHaveLength(1);
    }
  });

  it('accepts uuids', () => {
    const id = '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00';
    expect(roomKeys(id).meta).toBe(`room:{${id}}:meta`);
  });

  it.each(['', 'a:b', 'a{b', 'a}b', 'a b', 'x'.repeat(65)])(
    'refuses the id %j',
    (id) => {
      expect(() => roomKeys(id)).toThrow(/Invalid room id/);
      expect(() => keys.acts(id)).toThrow(/Invalid participant id/);
      expect(() => keys.act('p1', id)).toThrow(/Invalid action id/);
      expect(() => keys.op('p1', id)).toThrow(/Invalid op id/);
    },
  );
});

import { parseReadReply } from './stream-reply.js';

describe('parseReadReply', () => {
  it('reads no entry from a null reply and from an empty one', () => {
    expect(parseReadReply(null)).toEqual([]);
    expect(parseReadReply([['room:{a}:events', []]])).toEqual([]);
  });

  it('reads the entries in order', () => {
    expect(
      parseReadReply([
        [
          'room:{a}:events',
          [
            ['1-0', ['e', '{"seq":1}']],
            ['2-0', ['e', '{"seq":2}']],
          ],
        ],
      ]),
    ).toEqual([
      { id: '1-0', fields: ['e', '{"seq":1}'] },
      { id: '2-0', fields: ['e', '{"seq":2}'] },
    ]);
  });

  it('keeps an entry that was deleted from the stream, with null fields', () => {
    expect(parseReadReply([['k', [['3-0', null]]]])).toEqual([
      { id: '3-0', fields: null },
    ]);
  });

  it('refuses a reply of another shape', () => {
    expect(() => parseReadReply('OK')).toThrow();
    expect(() => parseReadReply([['k', [['1-0', 'x']]]])).toThrow();
  });
});

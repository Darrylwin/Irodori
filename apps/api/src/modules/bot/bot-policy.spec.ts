import { chooseReplaced, type RoomPresenceView } from './bot-policy.js';

const GRACE = 30_000;

function view(overrides: Partial<RoomPresenceView> = {}): RoomPresenceView {
  return {
    activeHumans: new Set(['a', 'b', 'c']),
    present: new Set(['a']),
    absentSince: new Map<string, number>([
      ['b', 1_000],
      ['c', 5_000],
    ]),
    ...overrides,
  };
}

describe('chooseReplaced', () => {
  it('picks the human who has been absent the longest, once the grace is over', () => {
    expect(chooseReplaced(view(), 40_000, GRACE)).toBe('b');
  });

  it('waits for the grace', () => {
    expect(chooseReplaced(view(), 20_000, GRACE)).toBeNull();
    expect(chooseReplaced(view(), 31_000, GRACE)).toBe('b');
  });

  it('takes the next one when the first is connected again', () => {
    expect(
      chooseReplaced(view({ present: new Set(['a', 'b']) }), 40_000, GRACE),
    ).toBe('c');
  });

  it('replaces nobody when nobody is connected', () => {
    expect(
      chooseReplaced(view({ present: new Set() }), 40_000, GRACE),
    ).toBeNull();
  });

  it('ignores a connection of somebody who is not seated', () => {
    expect(
      chooseReplaced(view({ present: new Set(['stranger']) }), 40_000, GRACE),
    ).toBeNull();
  });

  it('breaks a tie by the identifier', () => {
    expect(
      chooseReplaced(
        view({
          absentSince: new Map<string, number>([
            ['b', 1_000],
            ['c', 1_000],
          ]),
        }),
        40_000,
        GRACE,
      ),
    ).toBe('b');
  });
});

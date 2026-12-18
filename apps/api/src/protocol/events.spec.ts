import {
  EVENT_TYPES,
  EVENT_WIRE_NAMES,
  isDrawingEvent,
  parseStoredEvent,
  type StoredEvent,
  toEventDto,
  toWireType,
} from './events.js';

const painted: StoredEvent = {
  seq: 3,
  epoch: 0,
  type: 'CELLS_PAINTED',
  participantId: 'p1',
  actionId: 'a1',
  occurredAt: 1_700_000_000_000,
  payload: {
    cells: [
      [5, 2],
      [6, 1],
    ],
    prev: [0, 3],
  },
};

describe('wire names', () => {
  it('has one distinct lowercase dotted name per event type', () => {
    const names = Object.values(EVENT_WIRE_NAMES);
    expect(names).toHaveLength(EVENT_TYPES.length);
    expect(new Set(names).size).toBe(EVENT_TYPES.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-z]+\.[a-z]+$/);
    }
  });

  it.each([
    ['CELLS_PAINTED', 'cells.painted'],
    ['ACTION_UNDONE', 'action.undone'],
    ['MEMBER_JOINED', 'member.joined'],
    ['HOST_CHANGED', 'host.changed'],
    ['BOT_DEACTIVATED', 'bot.deactivated'],
    ['ROOM_EXPIRED', 'room.expired'],
  ] as const)('maps %s to %s', (type, wire) => {
    expect(toWireType(type)).toBe(wire);
  });
});

describe('isDrawingEvent', () => {
  it('is true for the two events that change the grid only', () => {
    const drawing = EVENT_TYPES.filter((type) => isDrawingEvent(type));
    expect(drawing).toEqual(['CELLS_PAINTED', 'ACTION_UNDONE']);
  });
});

describe('toEventDto', () => {
  it('uses the wire name, the version and never shows prev', () => {
    const dto = toEventDto(painted);
    expect(dto).toEqual({
      v: 1,
      type: 'cells.painted',
      seq: 3,
      epoch: 0,
      participantId: 'p1',
      actionId: 'a1',
      occurredAt: 1_700_000_000_000,
      payload: {
        cells: [
          [5, 2],
          [6, 1],
        ],
      },
    });
    expect(dto.payload).not.toHaveProperty('prev');
  });

  it('does not modify the stored event', () => {
    toEventDto(painted);
    expect(painted.payload).toHaveProperty('prev');
  });

  it('keeps the payload of an event that has no prev', () => {
    const joined: StoredEvent = {
      ...painted,
      type: 'MEMBER_JOINED',
      actionId: null,
      payload: { displayName: 'Alice', colorSlot: 0 },
    };
    expect(toEventDto(joined).payload).toEqual({
      displayName: 'Alice',
      colorSlot: 0,
    });
  });
});

describe('parseStoredEvent', () => {
  it('accepts a valid event', () => {
    expect(parseStoredEvent(painted)).toEqual(painted);
  });

  it('turns the empty objects of Lua into empty arrays for a drawing event', () => {
    const parsed = parseStoredEvent({
      ...painted,
      type: 'ACTION_UNDONE',
      payload: { cells: {}, prev: {} },
    });
    expect(parsed.payload).toEqual({ cells: [], prev: [] });
  });

  it('refuses an unknown type', () => {
    expect(() => parseStoredEvent({ ...painted, type: 'NOPE' })).toThrow();
  });

  it('refuses an unknown field', () => {
    expect(() => parseStoredEvent({ ...painted, extra: 1 })).toThrow();
  });

  it('refuses a seq below 1', () => {
    expect(() => parseStoredEvent({ ...painted, seq: 0 })).toThrow();
  });

  it('refuses a drawing event whose cells are malformed', () => {
    expect(() =>
      parseStoredEvent({ ...painted, payload: { cells: [[1]], prev: [0] } }),
    ).toThrow();
  });
});

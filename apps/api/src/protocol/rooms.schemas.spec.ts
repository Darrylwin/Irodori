import {
  acceptInviteBodySchema,
  createInviteBodySchema,
  createRoomBodySchema,
  joinRoomBodySchema,
  listMyRoomsQuerySchema,
  timelapseQuerySchema,
} from './rooms.schemas.js';

const PUZZLE_ID = '0192f0c2-7a3e-7d11-9c1b-5d1e0b7a1f00';

describe('createRoomBodySchema', () => {
  it('accepts a puzzle alone and a puzzle with a size', () => {
    expect(
      createRoomBodySchema.safeParse({ puzzleId: PUZZLE_ID }).success,
    ).toBe(true);
    expect(
      createRoomBodySchema.safeParse({ puzzleId: PUZZLE_ID, maxPlayers: 3 })
        .success,
    ).toBe(true);
  });

  it.each([0, 6, 1.5, '3'])('refuses maxPlayers %j', (maxPlayers) => {
    expect(
      createRoomBodySchema.safeParse({ puzzleId: PUZZLE_ID, maxPlayers })
        .success,
    ).toBe(false);
  });

  it('refuses a missing or malformed puzzle id and unknown fields', () => {
    expect(createRoomBodySchema.safeParse({}).success).toBe(false);
    expect(createRoomBodySchema.safeParse({ puzzleId: 'x' }).success).toBe(
      false,
    );
    expect(
      createRoomBodySchema.safeParse({ puzzleId: PUZZLE_ID, host: true })
        .success,
    ).toBe(false);
  });
});

describe('joinRoomBodySchema', () => {
  it('trims and uppercases the code', () => {
    expect(joinRoomBodySchema.parse({ code: ' ab3d9z ' })).toEqual({
      code: 'AB3D9Z',
    });
  });

  it.each(['', 'ABC12', 'ABC1234', 'ILO123', 'AB-D9Z'])(
    'refuses the code %j',
    (code) => {
      expect(joinRoomBodySchema.safeParse({ code }).success).toBe(false);
    },
  );
});

describe('createInviteBodySchema', () => {
  it('accepts an empty object and a missing body', () => {
    expect(createInviteBodySchema.parse({})).toEqual({});
    expect(createInviteBodySchema.parse(undefined)).toEqual({});
  });

  it('refuses zero uses, zero hours, too many uses and unknown fields', () => {
    expect(createInviteBodySchema.safeParse({ maxUses: 0 }).success).toBe(
      false,
    );
    expect(
      createInviteBodySchema.safeParse({ expiresInHours: 0 }).success,
    ).toBe(false);
    expect(createInviteBodySchema.safeParse({ maxUses: 1001 }).success).toBe(
      false,
    );
    expect(createInviteBodySchema.safeParse({ extra: 1 }).success).toBe(false);
  });
});

describe('acceptInviteBodySchema', () => {
  it('accepts a missing body and a valid name', () => {
    expect(acceptInviteBodySchema.parse(undefined)).toEqual({});
    expect(acceptInviteBodySchema.parse({ displayName: ' Zoé ' })).toEqual({
      displayName: 'Zoé',
    });
  });

  it('refuses an invalid name', () => {
    expect(
      acceptInviteBodySchema.safeParse({ displayName: '<b>' }).success,
    ).toBe(false);
  });
});

describe('listMyRoomsQuerySchema', () => {
  it('turns the limit into a number', () => {
    expect(
      listMyRoomsQuerySchema.parse({ limit: '10', status: 'closed' }),
    ).toEqual({ limit: 10, status: 'closed' });
  });

  it.each(['0', '51', 'abc', '1.5', ''])('refuses the limit %j', (limit) => {
    expect(listMyRoomsQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it('refuses an unknown status, a repeated filter and an unknown parameter', () => {
    expect(listMyRoomsQuerySchema.safeParse({ status: 'all' }).success).toBe(
      false,
    );
    expect(
      listMyRoomsQuerySchema.safeParse({ status: ['active', 'closed'] })
        .success,
    ).toBe(false);
    expect(listMyRoomsQuerySchema.safeParse({ page: '2' }).success).toBe(false);
  });
});

describe('timelapseQuerySchema', () => {
  it('accepts an empty query and turns the numbers into numbers', () => {
    expect(timelapseQuerySchema.parse({})).toEqual({});
    expect(
      timelapseQuerySchema.parse({ afterSeq: '40', limit: '100' }),
    ).toEqual({ afterSeq: 40, limit: 100 });
  });

  it.each([
    { limit: '0' },
    { limit: '2001' },
    { limit: 'abc' },
    { afterSeq: '-1' },
    { afterSeq: '2147483648' },
    { afterSeq: '' },
    { page: '2' },
  ])('refuses %j', (query) => {
    expect(timelapseQuerySchema.safeParse(query).success).toBe(false);
  });
});

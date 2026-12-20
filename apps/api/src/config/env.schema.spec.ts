import { parseEnv } from './env.schema.js';

const validEnv = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a'.repeat(32),
};

describe('parseEnv', () => {
  it('applies the defaults', () => {
    const config = parseEnv(validEnv);
    expect(config.PORT).toBe(3000);
    expect(config.MAX_PLAYERS).toBe(5);
    expect(config.PRESENCE_TTL_MS).toBe(45_000);
    expect(config.CORS_ORIGINS).toEqual([]);
  });

  it('lets an environment variable override a constant', () => {
    expect(parseEnv({ ...validEnv, MAX_PLAYERS: '3' }).MAX_PLAYERS).toBe(3);
  });

  it('splits the CORS origins list and trims it', () => {
    const config = parseEnv({
      ...validEnv,
      CORS_ORIGINS: ' https://a.test , https://b.test ',
    });
    expect(config.CORS_ORIGINS).toEqual(['https://a.test', 'https://b.test']);
  });

  it('refuses a JWT secret shorter than 32 characters', () => {
    expect(() => parseEnv({ ...validEnv, JWT_SECRET: 'short' })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('refuses a missing database url', () => {
    const { DATABASE_URL: _removed, ...rest } = validEnv;
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('refuses a non numeric constant', () => {
    expect(() => parseEnv({ ...validEnv, MAX_PLAYERS: 'many' })).toThrow(
      /MAX_PLAYERS/,
    );
  });

  it('starts the journal workers by default and lets them be switched off', () => {
    expect(parseEnv(validEnv).JOURNAL_ENABLED).toBe(true);
    expect(
      parseEnv({ ...validEnv, JOURNAL_ENABLED: 'false' }).JOURNAL_ENABLED,
    ).toBe(false);
    expect(() => parseEnv({ ...validEnv, JOURNAL_ENABLED: 'no' })).toThrow(
      /JOURNAL_ENABLED/,
    );
  });

  it('starts the bot and the jobs by default and lets them be switched off', () => {
    expect(parseEnv(validEnv).JOBS_ENABLED).toBe(true);
    expect(parseEnv({ ...validEnv, JOBS_ENABLED: 'false' }).JOBS_ENABLED).toBe(
      false,
    );
    expect(() => parseEnv({ ...validEnv, JOBS_ENABLED: 'no' })).toThrow(
      /JOBS_ENABLED/,
    );
  });
});

describe('TRUST_PROXY', () => {
  const parse = (value: string | undefined) =>
    parseEnv({
      ...validEnv,
      ...(value === undefined ? {} : { TRUST_PROXY: value }),
    }).TRUST_PROXY;

  it('trusts no proxy by default', () => {
    expect(parse(undefined)).toBe(false);
    expect(parse('false')).toBe(false);
    expect(parse('')).toBe(false);
  });

  it('reads a number of trusted hops', () => {
    expect(parse('1')).toBe(1);
  });

  it('reads a list of subnets', () => {
    expect(parse(' loopback , 10.0.0.0/8 ')).toEqual([
      'loopback',
      '10.0.0.0/8',
    ]);
  });

  it('refuses "true", which would let anyone spoof the client address', () => {
    expect(() => parse('true')).toThrow(/TRUST_PROXY/);
  });
});

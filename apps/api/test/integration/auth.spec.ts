import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { z } from 'zod';
import { sha256 } from '../../src/common/hash.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import { startTestApp, type TestApp } from './helpers/app.js';

const authResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    kind: z.enum(['GUEST', 'ACCOUNT']),
    displayName: z.string(),
    email: z.string().nullable(),
  }),
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string(),
});
type Auth = z.infer<typeof authResponseSchema>;

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

const PASSWORD = 'correct horse battery';

let db: TestDatabase;
let testApp: TestApp;

const api = () => request(testApp.app.getHttpServer());
const bearer = (auth: Auth) => `Bearer ${auth.accessToken}`;
const errorCode = (body: unknown) => errorSchema.parse(body).error.code;
const refresh = (token: string) =>
  api().post('/v1/auth/refresh').send({ refreshToken: token });
const loginFrom = (ip: string, password: string, email = 'bob@example.com') =>
  api()
    .post('/v1/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ email, password });

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users CASCADE`;
  await testApp.redis.flushdb();
});

async function guest(displayName = 'Alice'): Promise<Auth> {
  const response = await api()
    .post('/v1/auth/guest')
    .send({ displayName })
    .expect(201);
  return authResponseSchema.parse(response.body);
}

async function register(
  email: string,
  displayName: string | undefined = 'Bob',
): Promise<Auth> {
  const response = await api()
    .post('/v1/auth/register')
    .send({ email, password: PASSWORD, displayName })
    .expect(201);
  return authResponseSchema.parse(response.body);
}

describe('POST /v1/auth/guest', () => {
  it('creates a guest and a session', async () => {
    const auth = await guest('  Alice  ');
    expect(auth.user).toMatchObject({
      kind: 'GUEST',
      displayName: 'Alice',
      email: null,
    });

    const me = await api()
      .get('/v1/me')
      .set('Authorization', bearer(auth))
      .expect(200);
    expect(me.body).toEqual(auth.user);
  });

  it('stores the hash of the device token, never the token', async () => {
    const auth = await guest();
    const sessions = await testApp.prisma.session.findMany({
      where: { userId: auth.user.id },
    });
    expect(sessions).toHaveLength(1);
    const stored = Buffer.from(sessions[0]?.tokenHash ?? []);
    expect(stored.equals(Buffer.from(sha256(auth.refreshToken)))).toBe(true);
    expect(stored.toString('utf8')).not.toContain(auth.refreshToken);
  });

  it.each(['', '   ', 'x'.repeat(25), '<script>'])(
    'refuses the name %j',
    async (name) => {
      const response = await api()
        .post('/v1/auth/guest')
        .send({ displayName: name })
        .expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    },
  );

  it('refuses an unknown field', async () => {
    await api()
      .post('/v1/auth/guest')
      .send({ displayName: 'Alice', kind: 'ACCOUNT' })
      .expect(400);
  });
});

describe('POST /v1/auth/register', () => {
  it('creates an account with a normalized e-mail and an argon2id hash', async () => {
    const auth = await register(' Bob@Example.COM ');
    expect(auth.user).toMatchObject({
      kind: 'ACCOUNT',
      email: 'bob@example.com',
    });

    const credential = await testApp.prisma.credential.findFirstOrThrow({
      where: { userId: auth.user.id },
    });
    expect(credential.provider).toBe('PASSWORD');
    expect(credential.subject).toBe('bob@example.com');
    expect(credential.secretHash).toMatch(/^\$argon2id\$/);
    expect(credential.secretHash).not.toContain(PASSWORD);
  });

  it('requires a display name when there is no guest to upgrade', async () => {
    const response = await api()
      .post('/v1/auth/register')
      .send({ email: 'bob@example.com', password: PASSWORD })
      .expect(400);
    expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
  });

  it('refuses a short password', async () => {
    await api()
      .post('/v1/auth/register')
      .send({ email: 'bob@example.com', password: 'short', displayName: 'Bob' })
      .expect(400);
  });

  it('refuses an e-mail already used, whatever its case', async () => {
    await register('bob@example.com');
    const response = await api()
      .post('/v1/auth/register')
      .send({
        email: 'BOB@example.com',
        password: PASSWORD,
        displayName: 'Other',
      })
      .expect(409);
    expect(errorCode(response.body)).toBe('EMAIL_TAKEN');
  });

  it('lets exactly one of two concurrent registrations win', async () => {
    const send = () =>
      api().post('/v1/auth/register').send({
        email: 'race@example.com',
        password: PASSWORD,
        displayName: 'Race',
      });
    const statuses = (await Promise.all([send(), send()]))
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    expect(
      await testApp.prisma.user.count({ where: { kind: 'ACCOUNT' } }),
    ).toBe(1);
  });

  it('turns a guest into an account without changing the user', async () => {
    const asGuest = await guest('Alice');
    const response = await api()
      .post('/v1/auth/register')
      .set('Authorization', bearer(asGuest))
      .send({ email: 'alice@example.com', password: PASSWORD })
      .expect(201);
    const upgraded = authResponseSchema.parse(response.body);

    expect(upgraded.user).toMatchObject({
      id: asGuest.user.id,
      kind: 'ACCOUNT',
      displayName: 'Alice',
      email: 'alice@example.com',
    });
    const row = await testApp.prisma.user.findUniqueOrThrow({
      where: { id: asGuest.user.id },
    });
    expect(row.upgradedAt).not.toBeNull();

    // The guest device token is replaced by the new session.
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: asGuest.refreshToken })
      .expect(401);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: upgraded.refreshToken })
      .expect(200);
  });

  it('refuses an account that is already signed in', async () => {
    const account = await register('bob@example.com');
    const response = await api()
      .post('/v1/auth/register')
      .set('Authorization', bearer(account))
      .send({ email: 'other@example.com', password: PASSWORD })
      .expect(403);
    expect(errorCode(response.body)).toBe('FORBIDDEN');
  });

  it('refuses a token that is present but invalid', async () => {
    await api()
      .post('/v1/auth/register')
      .set('Authorization', 'Bearer garbage')
      .send({
        email: 'bob@example.com',
        password: PASSWORD,
        displayName: 'Bob',
      })
      .expect(401);
  });
});

describe('POST /v1/auth/login', () => {
  it('signs in whatever the case of the e-mail', async () => {
    const account = await register('bob@example.com');
    const response = await api()
      .post('/v1/auth/login')
      .send({ email: 'Bob@Example.com', password: PASSWORD })
      .expect(200);
    expect(authResponseSchema.parse(response.body).user.id).toBe(
      account.user.id,
    );
  });

  it('answers the same way for a wrong password and an unknown e-mail', async () => {
    await register('bob@example.com');
    const wrongPassword = await api()
      .post('/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'not the password' })
      .expect(401);
    const unknownEmail = await api()
      .post('/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'not the password' })
      .expect(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(errorCode(wrongPassword.body)).toBe('INVALID_CREDENTIALS');
  });
});

describe('POST /v1/auth/refresh', () => {
  it('issues a new token that works, for the same user', async () => {
    const first = await guest();
    const response = await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200);
    const second = authResponseSchema.parse(response.body);

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.user.id).toBe(first.user.id);

    const third = authResponseSchema.parse(
      (
        await api()
          .post('/v1/auth/refresh')
          .send({ refreshToken: second.refreshToken })
          .expect(200)
      ).body,
    );
    expect(third.refreshToken).not.toBe(second.refreshToken);
  });

  it('stops accepting the old token once it was rotated', async () => {
    const first = await guest();
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(401);
  });

  it('lets exactly one of two concurrent refreshes win', async () => {
    const auth = await guest();
    const send = () =>
      api().post('/v1/auth/refresh').send({ refreshToken: auth.refreshToken });
    const statuses = (await Promise.all([send(), send()]))
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);
  });

  it('slides the expiry of the session', async () => {
    const auth = await guest();
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: auth.refreshToken })
      .expect(200);
    const session = await testApp.prisma.session.findFirstOrThrow({
      where: { userId: auth.user.id },
    });
    const inDays = (session.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(inDays).toBeGreaterThan(89);
  });

  it('refuses an expired session', async () => {
    const auth = await guest();
    await testApp.prisma.session.updateMany({
      where: { userId: auth.user.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 86_400_000),
        expiresAt: new Date(Date.now() - 86_400_000),
      },
    });
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: auth.refreshToken })
      .expect(401);
  });

  it('refuses an unknown token', async () => {
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: 'nope' })
      .expect(401);
  });
});

describe('POST /v1/auth/logout', () => {
  it('revokes the session of the caller only', async () => {
    const account = await register('bob@example.com');
    const otherDevice = await api()
      .post('/v1/auth/login')
      .send({ email: 'bob@example.com', password: PASSWORD })
      .expect(200);
    const other = authResponseSchema.parse(otherDevice.body);

    await api()
      .post('/v1/auth/logout')
      .set('Authorization', bearer(account))
      .send({ refreshToken: account.refreshToken })
      .expect(204);

    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: account.refreshToken })
      .expect(401);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: other.refreshToken })
      .expect(200);
  });

  it('does not let a user revoke the session of somebody else', async () => {
    const alice = await guest('Alice');
    const mallory = await guest('Mallory');
    await api()
      .post('/v1/auth/logout')
      .set('Authorization', bearer(mallory))
      .send({ refreshToken: alice.refreshToken })
      .expect(204);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: alice.refreshToken })
      .expect(200);
  });

  it('requires authentication', async () => {
    await api().post('/v1/auth/logout').send({ refreshToken: 'x' }).expect(401);
  });
});

describe('access token verification', () => {
  const jwt = () => testApp.app.get(JwtService, { strict: false });
  const inTenMinutes = () => Math.floor(Date.now() / 1000) + 600;

  it('refuses a request without token', async () => {
    const response = await api().get('/v1/me').expect(401);
    expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
  });

  it('refuses a malformed header', async () => {
    await api().get('/v1/me').set('Authorization', 'Basic abc').expect(401);
  });

  it('refuses an expired token', async () => {
    const auth = await guest();
    const expired = jwt().sign({
      sub: auth.user.id,
      kind: 'GUEST',
      sid: 'x',
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    await api()
      .get('/v1/me')
      .set('Authorization', `Bearer ${expired}`)
      .expect(401);
  });

  it('refuses a token signed with another secret', async () => {
    const auth = await guest();
    const forged = new JwtService({
      secret: 'another-secret-of-more-than-32-characters',
    }).sign({
      sub: auth.user.id,
      kind: 'GUEST',
      sid: 'x',
      exp: inTenMinutes(),
    });
    await api()
      .get('/v1/me')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('refuses an unsigned token (alg none)', async () => {
    const auth = await guest();
    const part = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'none', typ: 'JWT' })}.${part({
      sub: auth.user.id,
      kind: 'GUEST',
      sid: 'x',
      exp: inTenMinutes(),
    })}.`;
    await api()
      .get('/v1/me')
      .set('Authorization', `Bearer ${unsigned}`)
      .expect(401);
  });

  it('refuses a validly signed token whose claims are incomplete', async () => {
    const auth = await guest();
    const partial = jwt().sign({ sub: auth.user.id, exp: inTenMinutes() });
    await api()
      .get('/v1/me')
      .set('Authorization', `Bearer ${partial}`)
      .expect(401);
  });

  it('leaves the health endpoints public', async () => {
    await api().get('/health').expect(200);
  });
});

describe('/v1/me', () => {
  it('renames the user', async () => {
    const auth = await guest('Alice');
    const response = await api()
      .patch('/v1/me')
      .set('Authorization', bearer(auth))
      .send({ displayName: 'Alicia' })
      .expect(200);
    expect(response.body).toMatchObject({
      id: auth.user.id,
      displayName: 'Alicia',
    });
  });

  it('refuses an invalid name', async () => {
    const auth = await guest();
    await api()
      .patch('/v1/me')
      .set('Authorization', bearer(auth))
      .send({ displayName: '' })
      .expect(400);
  });

  it('anonymizes the account in place and closes every way back in', async () => {
    const account = await register('bob@example.com');
    await api()
      .delete('/v1/me')
      .set('Authorization', bearer(account))
      .expect(204);

    const row = await testApp.prisma.user.findUniqueOrThrow({
      where: { id: account.user.id },
    });
    expect(row).toMatchObject({ displayName: 'Joueur anonyme', email: null });
    expect(row.anonymizedAt).not.toBeNull();
    expect(
      await testApp.prisma.credential.count({ where: { userId: row.id } }),
    ).toBe(0);
    expect(
      await testApp.prisma.session.count({ where: { userId: row.id } }),
    ).toBe(0);

    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: account.refreshToken })
      .expect(401);
    await api()
      .post('/v1/auth/login')
      .send({ email: 'bob@example.com', password: PASSWORD })
      .expect(401);
    // The access token is still signed for a few minutes, but the user is gone.
    await api().get('/v1/me').set('Authorization', bearer(account)).expect(401);
    await api()
      .patch('/v1/me')
      .set('Authorization', bearer(account))
      .send({ displayName: 'Back' })
      .expect(401);
  });

  it('frees the e-mail of a deleted account', async () => {
    const account = await register('bob@example.com');
    await api()
      .delete('/v1/me')
      .set('Authorization', bearer(account))
      .expect(204);
    const again = await register('bob@example.com', 'Bob again');
    expect(again.user.id).not.toBe(account.user.id);
  });
});

describe('login failure limits', () => {
  it('blocks a client after 5 failures, with Retry-After, but not another address', async () => {
    await register('bob@example.com');
    for (let i = 0; i < 5; i++) {
      await loginFrom('10.0.0.1', 'wrong').expect(401);
    }
    const blocked = await loginFrom('10.0.0.1', PASSWORD).expect(429);
    expect(errorCode(blocked.body)).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    await loginFrom('10.0.0.2', PASSWORD).expect(200);
  });

  it('does not count successful logins', async () => {
    await register('bob@example.com');
    for (let i = 0; i < 10; i++) {
      await loginFrom('10.0.0.1', PASSWORD).expect(200);
    }
    await loginFrom('10.0.0.1', 'wrong').expect(401);
  });

  it('resets the counters after a success', async () => {
    await register('bob@example.com');
    for (let i = 0; i < 4; i++) {
      await loginFrom('10.0.0.1', 'wrong').expect(401);
    }
    await loginFrom('10.0.0.1', PASSWORD).expect(200);
    for (let i = 0; i < 5; i++) {
      await loginFrom('10.0.0.1', 'wrong').expect(401);
    }
    await loginFrom('10.0.0.1', 'wrong').expect(429);
  });

  it('counts an unknown e-mail like a known one', async () => {
    for (let i = 0; i < 5; i++) {
      await loginFrom('10.0.0.1', 'wrong', 'nobody@example.com').expect(401);
    }
    await loginFrom('10.0.0.1', 'wrong', 'nobody@example.com').expect(429);
  });

  it('locks the account after 20 failures spread over many addresses', async () => {
    await register('bob@example.com');
    for (let i = 0; i < 20; i++) {
      await loginFrom(`10.0.1.${i}`, 'wrong').expect(401);
    }
    const blocked = await loginFrom('10.0.2.1', PASSWORD).expect(429);
    expect(errorCode(blocked.body)).toBe('RATE_LIMITED');
  });
});

describe('revocation of access tokens', () => {
  it('refuses the access token of a session that logged out', async () => {
    const auth = await guest();
    await api().get('/v1/me').set('Authorization', bearer(auth)).expect(200);
    await api()
      .post('/v1/auth/logout')
      .set('Authorization', bearer(auth))
      .send({ refreshToken: auth.refreshToken })
      .expect(204);
    await api().get('/v1/me').set('Authorization', bearer(auth)).expect(401);
  });

  it('keeps the entry for the lifetime of an access token, no longer', async () => {
    const auth = await guest();
    await api()
      .post('/v1/auth/logout')
      .set('Authorization', bearer(auth))
      .send({ refreshToken: auth.refreshToken })
      .expect(204);
    const session = await testApp.prisma.session.findFirstOrThrow({
      where: { userId: auth.user.id },
    });
    const ttl = await testApp.redis.ttl(`revoked:sid:${session.id}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(15 * 60 + 60);
  });

  it('refuses the guest access token once the guest became an account', async () => {
    const asGuest = await guest('Alice');
    await api()
      .post('/v1/auth/register')
      .set('Authorization', bearer(asGuest))
      .send({ email: 'alice@example.com', password: PASSWORD })
      .expect(201);
    await api().get('/v1/me').set('Authorization', bearer(asGuest)).expect(401);
  });

  it('refuses the access tokens of every session of a deleted account', async () => {
    const first = await register('bob@example.com');
    const second = authResponseSchema.parse(
      (
        await api()
          .post('/v1/auth/login')
          .send({ email: 'bob@example.com', password: PASSWORD })
          .expect(200)
      ).body,
    );
    await api()
      .delete('/v1/me')
      .set('Authorization', bearer(first))
      .expect(204);

    const denied = await testApp.redis.keys('revoked:sid:*');
    expect(denied).toHaveLength(2);
    await api().get('/v1/me').set('Authorization', bearer(second)).expect(401);
  });
});

describe('replay of a rotated refresh token', () => {
  it('revokes the whole session, the legitimate holder included', async () => {
    const first = await guest();
    const second = authResponseSchema.parse(
      (await refresh(first.refreshToken).expect(200)).body,
    );

    // An attacker (or a buggy client) replays the token that was already rotated.
    await refresh(first.refreshToken).expect(401);

    await refresh(second.refreshToken).expect(401);
    await api().get('/v1/me').set('Authorization', bearer(second)).expect(401);
    await api().get('/v1/me').set('Authorization', bearer(first)).expect(401);
    const session = await testApp.prisma.session.findFirstOrThrow({
      where: { userId: first.user.id },
    });
    expect(session.revokedAt).not.toBeNull();
  });

  it('leaves the other devices of the user alone', async () => {
    await register('bob@example.com');
    const phone = authResponseSchema.parse(
      (
        await api()
          .post('/v1/auth/login')
          .send({ email: 'bob@example.com', password: PASSWORD })
          .expect(200)
      ).body,
    );
    const tablet = authResponseSchema.parse(
      (
        await api()
          .post('/v1/auth/login')
          .send({ email: 'bob@example.com', password: PASSWORD })
          .expect(200)
      ).body,
    );

    await refresh(phone.refreshToken).expect(200);
    await refresh(phone.refreshToken).expect(401);

    await refresh(tablet.refreshToken).expect(200);
  });

  it('does nothing special for a token that never existed', async () => {
    const auth = await guest();
    await refresh('never-issued').expect(401);
    await refresh(auth.refreshToken).expect(200);
  });
});

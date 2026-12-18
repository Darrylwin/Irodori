import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { sha256 } from '../../src/common/hash.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import { startTestApp, type TestApp } from './helpers/app.js';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import {
  account,
  bearer,
  createRoom,
  errorCode,
  guest,
  http,
  joinedSchema,
  puzzleIdOf,
  type TestUser,
} from './helpers/rooms-api.js';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

const inviteSchema = z.object({
  id: z.string(),
  url: z.string().optional(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  maxUses: z.number().nullable(),
  useCount: z.number(),
  createdAt: z.string(),
});

const acceptedSchema = joinedSchema.extend({
  auth: z
    .object({
      user: z.object({ id: z.string(), kind: z.string() }),
      accessToken: z.string(),
      refreshToken: z.string(),
    })
    .optional(),
});

let db: TestDatabase;
let testApp: TestApp;
let puzzleId = '';

const app = () => testApp.app;
const as = (user: TestUser) => ({ Authorization: bearer(user) });

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: false });
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

beforeEach(async () => {
  await testApp.prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await testApp.redis.flushdb();
  await seedPuzzles(testApp.prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = await puzzleIdOf(testApp.prisma);
});

async function newInvite(
  host: TestUser,
  roomId: string,
  body: Record<string, unknown> = {},
) {
  const response = await http(app())
    .post(`/v1/rooms/${roomId}/invites`)
    .set(as(host))
    .send(body)
    .expect(201);
  const invite = inviteSchema.parse(response.body);
  const token = invite.url?.split('/i/').at(-1) ?? '';
  return { invite, token };
}

const accept = (token: string, body: Record<string, unknown> = {}) =>
  http(app()).post(`/v1/invites/${token}/accept`).send(body);

async function hostedRoom(maxPlayers?: number) {
  const alice = await guest(app(), 'Alice');
  const created = await createRoom(app(), alice, puzzleId, maxPlayers);
  return { alice, ...created };
}

// ---------------------------------------------------------------------------
//  Management by the host
// ---------------------------------------------------------------------------

describe('invites of a room', () => {
  it('creates a link whose token is stored hashed only', async () => {
    const { alice, room } = await hostedRoom();
    const { invite, token } = await newInvite(alice, room.id);

    expect(invite.url).toMatch(/^https:\/\/.+\/i\/[A-Za-z0-9_-]{22}$/);
    expect(invite).toMatchObject({
      revokedAt: null,
      maxUses: null,
      useCount: 0,
    });
    const hours = (Date.parse(invite.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23);
    expect(hours).toBeLessThanOrEqual(24);

    const row = await testApp.prisma.roomInvite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(Buffer.from(row.tokenHash).equals(Buffer.from(sha256(token)))).toBe(
      true,
    );
  });

  it('honours a duration and a number of uses, and refuses the invalid ones', async () => {
    const { alice, room } = await hostedRoom();
    const { invite } = await newInvite(alice, room.id, {
      expiresInHours: 2,
      maxUses: 3,
    });
    expect(invite.maxUses).toBe(3);
    const hours = (Date.parse(invite.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(1);
    expect(hours).toBeLessThanOrEqual(2);

    for (const body of [
      { expiresInHours: 169 },
      { expiresInHours: 0 },
      { maxUses: 0 },
      { token: 'chosen' },
    ]) {
      const response = await http(app())
        .post(`/v1/rooms/${room.id}/invites`)
        .set(as(alice))
        .send(body)
        .expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    }
  });

  it('accepts a request without body', async () => {
    const { alice, room } = await hostedRoom();
    await http(app())
      .post(`/v1/rooms/${room.id}/invites`)
      .set(as(alice))
      .expect(201);
  });

  it('is reserved to the host of a room that is open', async () => {
    const { alice, room } = await hostedRoom();
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { token } = await newInvite(alice, room.id);
    await accept(token).send({ displayName: 'Carol' }).expect(201);
    const carol = await guest(app(), 'Carol2');

    const asPlayer = await http(app())
      .post(`/v1/rooms/${room.id}/invites`)
      .set(as(bob))
      .send({})
      .expect(403);
    expect(errorCode(asPlayer.body)).toBe('NOT_A_MEMBER');
    expect(
      errorCode(
        (
          await http(app())
            .get(`/v1/rooms/${room.id}/invites`)
            .set(as(carol))
            .expect(403)
        ).body,
      ),
    ).toBe('NOT_A_MEMBER');

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    const closed = await http(app())
      .post(`/v1/rooms/${room.id}/invites`)
      .set(as(alice))
      .send({})
      .expect(409);
    expect(errorCode(closed.body)).toBe('ROOM_CLOSED');
  });

  it('refuses a player who is a member', async () => {
    const { alice, room } = await hostedRoom();
    const { token } = await newInvite(alice, room.id);
    const accepted = acceptedSchema.parse(
      (await accept(token, { displayName: 'Bob' }).expect(201)).body,
    );
    const bob: TestUser = {
      id: accepted.auth?.user.id ?? '',
      token: accepted.auth?.accessToken ?? '',
      name: 'Bob',
    };
    const response = await http(app())
      .post(`/v1/rooms/${room.id}/invites`)
      .set(as(bob))
      .send({})
      .expect(403);
    expect(errorCode(response.body)).toBe('FORBIDDEN');
  });

  it('lists the invites without their url, and revokes them', async () => {
    const { alice, room } = await hostedRoom();
    const { invite, token } = await newInvite(alice, room.id);

    const list = z
      .object({ items: z.array(inviteSchema) })
      .parse(
        (
          await http(app())
            .get(`/v1/rooms/${room.id}/invites`)
            .set(as(alice))
            .expect(200)
        ).body,
      );
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.id).toBe(invite.id);
    expect(list.items[0]).not.toHaveProperty('url');

    const revoke = () =>
      http(app())
        .delete(`/v1/rooms/${room.id}/invites/${invite.id}`)
        .set(as(alice));
    await revoke().expect(204);
    await revoke().expect(204);

    const preview = await http(app()).get(`/v1/invites/${token}`).expect(410);
    expect(errorCode(preview.body)).toBe('INVITE_INVALID');
    const listed = z
      .object({ items: z.array(inviteSchema) })
      .parse(
        (
          await http(app())
            .get(`/v1/rooms/${room.id}/invites`)
            .set(as(alice))
            .expect(200)
        ).body,
      );
    expect(listed.items[0]?.revokedAt).not.toBeNull();
  });

  it('answers NOT_FOUND for an unknown invite and for the invite of another room', async () => {
    const { alice, room } = await hostedRoom();
    const mallory = await guest(app(), 'Mallory');
    const other = await createRoom(app(), mallory, puzzleId);
    const { invite } = await newInvite(mallory, other.room.id);

    for (const id of [randomUUID(), invite.id]) {
      const response = await http(app())
        .delete(`/v1/rooms/${room.id}/invites/${id}`)
        .set(as(alice))
        .expect(404);
      expect(errorCode(response.body)).toBe('NOT_FOUND');
    }
  });
});

// ---------------------------------------------------------------------------
//  Preview and acceptance
// ---------------------------------------------------------------------------

describe('GET /v1/invites/:token', () => {
  it('shows the preview without authentication', async () => {
    const { alice, room } = await hostedRoom(4);
    const { token } = await newInvite(alice, room.id);
    const response = await http(app()).get(`/v1/invites/${token}`).expect(200);
    expect(response.body).toEqual({
      puzzleTitle: 'Disque d’essai',
      memberCount: 1,
      maxPlayers: 4,
      status: 'ACTIVE',
    });
  });

  it('answers the same way for an unknown, a malformed, an expired and an exhausted link', async () => {
    const { alice, room } = await hostedRoom();
    const expired = await newInvite(alice, room.id);
    await testApp.prisma.roomInvite.update({
      where: { id: expired.invite.id },
      data: {
        createdAt: new Date(Date.now() - 7_200_000),
        expiresAt: new Date(Date.now() - 3_600_000),
      },
    });
    const exhausted = await newInvite(alice, room.id, { maxUses: 1 });
    await accept(exhausted.token, { displayName: 'Bob' }).expect(201);

    const tokens = ['A'.repeat(22), 'short', expired.token, exhausted.token];
    const bodies: unknown[] = [];
    for (const token of tokens) {
      const response = await http(app())
        .get(`/v1/invites/${token}`)
        .expect(410);
      expect(errorCode(response.body)).toBe('INVITE_INVALID');
      bodies.push(response.body);
    }
    for (const body of bodies) expect(body).toEqual(bodies[0]);
  });
});

describe('POST /v1/invites/:token/accept', () => {
  it('opens a guest session for somebody without account and seats him', async () => {
    const { alice, room } = await hostedRoom();
    const { invite, token } = await newInvite(alice, room.id);

    const accepted = acceptedSchema.parse(
      (await accept(token, { displayName: 'Bob' }).expect(201)).body,
    );
    expect(accepted.auth?.user.kind).toBe('GUEST');
    expect(accepted.participant).toMatchObject({
      role: 'PLAYER',
      displayName: 'Bob',
      colorSlot: 1,
    });
    expect(accepted.room.members).toHaveLength(2);

    const row = await testApp.prisma.roomParticipant.findUniqueOrThrow({
      where: { id: accepted.participant.id },
    });
    expect(row).toMatchObject({
      joinMethod: 'INVITE_LINK',
      inviteId: invite.id,
      userId: accepted.auth?.user.id,
    });
    expect(
      (
        await testApp.prisma.roomInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).useCount,
    ).toBe(1);

    // The session that came back works.
    await http(app())
      .get(`/v1/rooms/${room.id}`)
      .set('Authorization', `Bearer ${accepted.auth?.accessToken ?? ''}`)
      .expect(200);
  });

  it('requires a name when there is no session', async () => {
    const { alice, room } = await hostedRoom();
    const { token } = await newInvite(alice, room.id);
    const response = await accept(token).expect(400);
    expect(errorCode(response.body)).toBe('VALIDATION_FAILED');
    expect(await testApp.prisma.user.count()).toBe(1);
  });

  it('does not create a guest for a link that is not valid', async () => {
    const before = await testApp.prisma.user.count();
    await accept('A'.repeat(22), { displayName: 'Bob' }).expect(410);
    expect(await testApp.prisma.user.count()).toBe(before);
  });

  it('seats a signed in user without creating a session', async () => {
    const { alice, room } = await hostedRoom();
    const bob = await account(app(), 'bob@example.com', 'Bob');
    const { token } = await newInvite(alice, room.id);

    const response = await http(app())
      .post(`/v1/invites/${token}/accept`)
      .set(as(bob))
      .expect(201);
    const accepted = acceptedSchema.parse(response.body);
    expect(accepted.auth).toBeUndefined();
    expect(accepted.participant.displayName).toBe('Bob');
  });

  it('refuses an invalid token of session', async () => {
    const { alice, room } = await hostedRoom();
    const { token } = await newInvite(alice, room.id);
    await http(app())
      .post(`/v1/invites/${token}/accept`)
      .set('Authorization', 'Bearer garbage')
      .send({ displayName: 'Bob' })
      .expect(401);
  });

  it('suffixes a name that is taken in the room', async () => {
    const { alice, room } = await hostedRoom();
    const { token } = await newInvite(alice, room.id);
    const accepted = acceptedSchema.parse(
      (await accept(token, { displayName: 'alice' }).expect(201)).body,
    );
    expect(accepted.participant.displayName).toBe('alice2');
  });

  it('counts a use only when somebody is seated, not when a member comes back', async () => {
    const { alice, room } = await hostedRoom();
    const { invite, token } = await newInvite(alice, room.id);
    const first = acceptedSchema.parse(
      (await accept(token, { displayName: 'Bob' }).expect(201)).body,
    );
    const bob: TestUser = {
      id: first.auth?.user.id ?? '',
      token: first.auth?.accessToken ?? '',
      name: 'Bob',
    };

    const again = acceptedSchema.parse(
      (
        await http(app())
          .post(`/v1/invites/${token}/accept`)
          .set(as(bob))
          .expect(201)
      ).body,
    );
    expect(again.participant.id).toBe(first.participant.id);
    expect(
      (
        await testApp.prisma.roomInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).useCount,
    ).toBe(1);
  });

  it('refuses a revoked, an expired and an exhausted link', async () => {
    const { alice, room } = await hostedRoom();
    const revoked = await newInvite(alice, room.id);
    await http(app())
      .delete(`/v1/rooms/${room.id}/invites/${revoked.invite.id}`)
      .set(as(alice))
      .expect(204);
    const expired = await newInvite(alice, room.id);
    await testApp.prisma.roomInvite.update({
      where: { id: expired.invite.id },
      data: {
        createdAt: new Date(Date.now() - 7_200_000),
        expiresAt: new Date(Date.now() - 3_600_000),
      },
    });
    const single = await newInvite(alice, room.id, { maxUses: 1 });
    await accept(single.token, { displayName: 'Bob' }).expect(201);

    for (const token of [revoked.token, expired.token, single.token]) {
      const response = await accept(token, { displayName: 'Eve' }).expect(410);
      expect(errorCode(response.body)).toBe('INVITE_INVALID');
    }
  });

  it('answers ROOM_FULL without consuming the invite, and ROOM_CLOSED for a closed room', async () => {
    const { alice, room } = await hostedRoom(2);
    const { invite, token } = await newInvite(alice, room.id);
    await accept(token, { displayName: 'Bob' }).expect(201);

    const full = await accept(token, { displayName: 'Carol' }).expect(409);
    expect(errorCode(full.body)).toBe('ROOM_FULL');
    expect(
      (
        await testApp.prisma.roomInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).useCount,
    ).toBe(1);

    await http(app())
      .post(`/v1/rooms/${room.id}/end`)
      .set(as(alice))
      .expect(204);
    const closed = await accept(token, { displayName: 'Dave' }).expect(409);
    expect(errorCode(closed.body)).toBe('ROOM_CLOSED');
  });

  it('refuses a member who was removed', async () => {
    const { alice, room } = await hostedRoom();
    const { token } = await newInvite(alice, room.id);
    const first = acceptedSchema.parse(
      (await accept(token, { displayName: 'Bob' }).expect(201)).body,
    );
    const bob: TestUser = {
      id: first.auth?.user.id ?? '',
      token: first.auth?.accessToken ?? '',
      name: 'Bob',
    };
    await http(app())
      .post(`/v1/rooms/${room.id}/members/${first.participant.id}/remove`)
      .set(as(alice))
      .expect(204);

    const response = await http(app())
      .post(`/v1/invites/${token}/accept`)
      .set(as(bob))
      .expect(403);
    expect(errorCode(response.body)).toBe('REMOVED_FROM_ROOM');
  });
});

// ---------------------------------------------------------------------------
//  Concurrent admission
// ---------------------------------------------------------------------------

describe('concurrent arrivals', () => {
  it('seats exactly the places that are left: ten arrivals, five humans in the room', async () => {
    const { alice, room } = await hostedRoom(5);
    const { invite, token } = await newInvite(alice, room.id);

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, n) =>
        accept(token, { displayName: `Player${n}` }),
      ),
    );

    expect(responses.filter((r) => r.status === 201)).toHaveLength(4);
    const refused = responses.filter((r) => r.status === 409);
    expect(refused).toHaveLength(6);
    for (const response of refused) {
      expect(errorCode(response.body)).toBe('ROOM_FULL');
    }

    const seated = await testApp.prisma.roomParticipant.findMany({
      where: { roomId: room.id, kind: 'HUMAN', status: 'ACTIVE' },
      select: { colorSlot: true },
    });
    expect(seated).toHaveLength(5);
    expect(new Set(seated.map((member) => member.colorSlot)).size).toBe(5);
    expect(
      (
        await testApp.prisma.roomInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).useCount,
    ).toBe(4);
  });

  it('lets a limited invite seat exactly its number of uses', async () => {
    const { alice, room } = await hostedRoom(5);
    const { invite, token } = await newInvite(alice, room.id, { maxUses: 2 });

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, n) =>
        accept(token, { displayName: `Player${n}` }),
      ),
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(2);
    expect(responses.filter((r) => r.status === 410)).toHaveLength(4);
    expect(
      (
        await testApp.prisma.roomInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).useCount,
    ).toBe(2);
  });
});

import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { z } from 'zod';

export const PASSWORD = 'correct horse battery';

export interface TestUser {
  id: string;
  token: string;
  name: string;
}

const authSchema = z.object({
  user: z.object({ id: z.string() }),
  accessToken: z.string(),
});

export const participantSchema = z.object({
  id: z.string(),
  kind: z.enum(['HUMAN', 'BOT']),
  role: z.enum(['HOST', 'PLAYER']),
  status: z.enum(['ACTIVE', 'LEFT', 'REMOVED']),
  displayName: z.string(),
  colorSlot: z.number().int(),
  joinedAt: z.string(),
});

export const roomSchema = z.object({
  id: z.string(),
  code: z.string(),
  mode: z.literal('COLOR_BY_NUMBERS'),
  status: z.enum(['ACTIVE', 'COMPLETED', 'ENDED', 'EXPIRED']),
  puzzleId: z.string(),
  maxPlayers: z.number().int(),
  correctCells: z.number().int(),
  paintableCells: z.number().int(),
  epoch: z.number().int(),
  hostParticipantId: z.string().nullable(),
  members: z.array(participantSchema),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
});

export const joinedSchema = z.object({
  room: roomSchema,
  participant: participantSchema,
});

export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export const http = (app: INestApplication) => request(app.getHttpServer());
export const bearer = (user: TestUser) => `Bearer ${user.token}`;
export const errorCode = (body: unknown) => errorSchema.parse(body).error.code;

export async function guest(
  app: INestApplication,
  name: string,
): Promise<TestUser> {
  const response = await http(app)
    .post('/v1/auth/guest')
    .send({ displayName: name })
    .expect(201);
  const auth = authSchema.parse(response.body);
  return { id: auth.user.id, token: auth.accessToken, name };
}

export async function account(
  app: INestApplication,
  email: string,
  name: string,
): Promise<TestUser> {
  const response = await http(app)
    .post('/v1/auth/register')
    .send({ email, password: PASSWORD, displayName: name })
    .expect(201);
  const auth = authSchema.parse(response.body);
  return { id: auth.user.id, token: auth.accessToken, name };
}

export async function puzzleIdOf(
  prisma: PrismaClient,
  slug = 'disque-test',
): Promise<string> {
  const puzzle = await prisma.puzzle.findFirstOrThrow({
    where: { slug },
    select: { id: true },
  });
  return puzzle.id;
}

export async function createRoom(
  app: INestApplication,
  user: TestUser,
  puzzleId: string,
  maxPlayers?: number,
) {
  const response = await http(app)
    .post('/v1/rooms')
    .set('Authorization', bearer(user))
    .send(maxPlayers === undefined ? { puzzleId } : { puzzleId, maxPlayers })
    .expect(201);
  return joinedSchema.parse(response.body);
}

export const joinWithCode = (
  app: INestApplication,
  user: TestUser,
  code: string,
) =>
  http(app)
    .post('/v1/rooms/join')
    .set('Authorization', bearer(user))
    .send({ code });

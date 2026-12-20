import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import { z } from 'zod';
import type { EventDto } from '../../../src/protocol/events.js';
import {
  type CursorMessage,
  type JoinAck,
  type JoinSuccessAck,
  type PaintAck,
  type PaintSuccessAck,
  cursorMessageSchema,
  eventDtoSchema,
  joinAckSchema,
  paintAckSchema,
  presenceMessageSchema,
} from '../../../src/protocol/realtime.schemas.js';
import { startTestApp, type TestApp } from '../../integration/helpers/app.js';
import {
  bearer,
  createRoom,
  guest,
  http,
  type TestUser,
} from '../../integration/helpers/rooms-api.js';

export interface RealtimeApp {
  testApp: TestApp;
  port: number;
}

/** The real application, listening on a free port. */
export async function startRealtimeApp(
  databaseUrl: string,
): Promise<RealtimeApp> {
  const testApp = await startTestApp(databaseUrl, { rateLimit: false });
  await testApp.app.listen(0);
  const address: unknown = testApp.app.getHttpServer().address();
  const { port } = z.object({ port: z.number().int() }).parse(address);
  return { testApp, port };
}

/** A client that records everything the server broadcasts to it. */
export class TestClient {
  readonly events: EventDto[] = [];
  readonly presences: string[][] = [];
  readonly cursors: CursorMessage[] = [];
  disconnectReason: string | null = null;

  constructor(readonly socket: Socket) {
    socket.on('evt', (raw: unknown) => {
      this.events.push(eventDtoSchema.parse(raw));
    });
    socket.on('presence', (raw: unknown) => {
      this.presences.push(presenceMessageSchema.parse(raw).present);
    });
    socket.on('cursor', (raw: unknown) => {
      this.cursors.push(cursorMessageSchema.parse(raw));
    });
    socket.on('disconnect', (reason: string) => {
      this.disconnectReason = reason;
    });
  }

  async call(event: string, payload: unknown): Promise<unknown> {
    const answer: unknown = await this.socket
      .timeout(5_000)
      .emitWithAck(event, payload);
    return answer;
  }

  async join(
    roomId: string,
    extra: Record<string, unknown> = {},
  ): Promise<JoinAck> {
    return joinAckSchema.parse(
      await this.call('room.join', { v: 1, roomId, ...extra }),
    );
  }

  async joinOk(
    roomId: string,
    extra: Record<string, unknown> = {},
  ): Promise<JoinSuccessAck> {
    const ack = await this.join(roomId, extra);
    if (!ack.ok) throw new Error(`room.join refused: ${ack.code}`);
    return ack;
  }

  async paint(
    cells: [number, number][],
    ids: { opId?: string; actionId?: string } = {},
  ): Promise<PaintAck> {
    return paintAckSchema.parse(
      await this.call('cells.paint', {
        v: 1,
        opId: ids.opId ?? randomUUID(),
        actionId: ids.actionId ?? randomUUID(),
        cells,
      }),
    );
  }

  async paintOk(
    cells: [number, number][],
    ids: { opId?: string; actionId?: string } = {},
  ): Promise<PaintSuccessAck> {
    const ack = await this.paint(cells, ids);
    if (!ack.ok) throw new Error(`cells.paint refused: ${ack.code}`);
    return ack;
  }

  close(): void {
    this.socket.close();
  }
}

export async function connectClient(
  port: number,
  token: string | undefined,
): Promise<TestClient> {
  const socket = io(`http://127.0.0.1:${port}/play`, {
    transports: ['websocket'],
    auth: token === undefined ? {} : { token },
    forceNew: true,
    reconnection: false,
  });
  const client = new TestClient(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return client;
}

export interface Seat {
  user: TestUser;
  participantId: string;
}

const inviteResponseSchema = z.object({ url: z.string() });
const acceptedResponseSchema = z.object({
  participant: z.object({ id: z.string() }),
  auth: z.object({
    user: z.object({ id: z.string() }),
    accessToken: z.string(),
  }),
});

/** A room with its host and `guests` other players (seated through an invite link). */
export async function openRoom(
  app: INestApplication,
  puzzleId: string,
  guests: number,
  maxPlayers = 5,
): Promise<{ roomId: string; host: Seat; others: Seat[] }> {
  const alice = await guest(app, 'Alice');
  const created = await createRoom(app, alice, puzzleId, maxPlayers);
  const host: Seat = { user: alice, participantId: created.participant.id };
  const others: Seat[] = [];
  if (guests === 0) return { roomId: created.room.id, host, others };

  const invite = inviteResponseSchema.parse(
    (
      await http(app)
        .post(`/v1/rooms/${created.room.id}/invites`)
        .set('Authorization', bearer(alice))
        .send({})
        .expect(201)
    ).body,
  );
  const token = invite.url.split('/i/').at(-1) ?? '';
  for (let n = 1; n <= guests; n += 1) {
    const name = `Player${n}`;
    const accepted = acceptedResponseSchema.parse(
      (
        await http(app)
          .post(`/v1/invites/${token}/accept`)
          .send({ displayName: name })
          .expect(201)
      ).body,
    );
    others.push({
      user: {
        id: accepted.auth.user.id,
        token: accepted.auth.accessToken,
        name,
      },
      participantId: accepted.participant.id,
    });
  }
  return { roomId: created.room.id, host, others };
}

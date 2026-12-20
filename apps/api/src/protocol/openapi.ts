import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { ERROR_HTTP_STATUS, type ErrorCode } from '../common/errors.js';
import {
  guestBodySchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
  updateMeBodySchema,
} from './auth.schemas.js';
import {
  acceptedInviteSchema,
  authResponseSchema,
  healthSchema,
  inviteDtoSchema,
  inviteListSchema,
  invitePreviewSchema,
  joinedRoomSchema,
  myRoomsPageSchema,
  puzzleDtoSchema,
  puzzleListSchema,
  readinessSchema,
  roomResultSchema,
  timelapseSchema,
  userDtoSchema,
} from './dto.schemas.js';
import { roomDtoSchema } from './realtime.schemas.js';
import { listPuzzlesQuerySchema } from './puzzles.schemas.js';
import {
  acceptInviteBodySchema,
  createInviteBodySchema,
  createRoomBodySchema,
  joinRoomBodySchema,
  listMyRoomsQuerySchema,
  timelapseQuerySchema,
} from './rooms.schemas.js';

extendZodWithOpenApi(z);

type Responses = NonNullable<
  Parameters<OpenAPIRegistry['registerPath']>[0]['responses']
>;

type Auth = 'required' | 'optional' | 'public';

interface Route {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  tag: string;
  summary: string;
  auth: Auth;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  success: { status: number; description: string; schema?: z.ZodType };
  also?: { status: number; description: string; schema: z.ZodType };
  errors: readonly ErrorCode[];
}

const json = (schema: z.ZodType) => ({
  content: { 'application/json': { schema } },
});

const errorBodySchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

const idParams = z.object({ id: z.uuid() });
const memberParams = z.object({ id: z.uuid(), participantId: z.uuid() });
const inviteParams = z.object({ id: z.uuid(), inviteId: z.uuid() });
const tokenParams = z.object({ token: z.string() });

const LIMITED: ErrorCode = 'RATE_LIMITED';
const MEMBER_ERRORS: readonly ErrorCode[] = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'NOT_A_MEMBER',
  'REMOVED_FROM_ROOM',
  LIMITED,
];

const ROUTES: readonly Route[] = [
  {
    method: 'get',
    path: '/health',
    tag: 'health',
    summary: 'Liveness',
    auth: 'public',
    success: {
      status: 200,
      description: 'The process answers',
      schema: healthSchema,
    },
    errors: [],
  },
  {
    method: 'get',
    path: '/health/ready',
    tag: 'health',
    summary: 'Readiness (PostgreSQL and Redis)',
    auth: 'public',
    success: { status: 200, description: 'Ready', schema: readinessSchema },
    also: {
      status: 503,
      description: 'A dependency is down',
      schema: readinessSchema,
    },
    errors: [],
  },
  {
    method: 'post',
    path: '/v1/auth/guest',
    tag: 'auth',
    summary: 'Opens a guest session',
    auth: 'public',
    body: guestBodySchema,
    success: {
      status: 201,
      description: 'Guest session',
      schema: authResponseSchema,
    },
    errors: ['VALIDATION_FAILED', LIMITED],
  },
  {
    method: 'post',
    path: '/v1/auth/register',
    tag: 'auth',
    summary: 'Creates an account, or turns the calling guest into one',
    auth: 'optional',
    body: registerBodySchema,
    success: {
      status: 201,
      description: 'Account session',
      schema: authResponseSchema,
    },
    errors: [
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'FORBIDDEN',
      'EMAIL_TAKEN',
      LIMITED,
    ],
  },
  {
    method: 'post',
    path: '/v1/auth/login',
    tag: 'auth',
    summary: 'Signs in with e-mail and password',
    auth: 'public',
    body: loginBodySchema,
    success: {
      status: 200,
      description: 'Account session',
      schema: authResponseSchema,
    },
    errors: ['VALIDATION_FAILED', 'INVALID_CREDENTIALS', LIMITED],
  },
  {
    method: 'post',
    path: '/v1/auth/refresh',
    tag: 'auth',
    summary: 'Rotates the session token',
    auth: 'public',
    body: refreshBodySchema,
    success: {
      status: 200,
      description: 'New tokens',
      schema: authResponseSchema,
    },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'post',
    path: '/v1/auth/logout',
    tag: 'auth',
    summary: 'Revokes the session of the caller',
    auth: 'required',
    body: refreshBodySchema,
    success: { status: 204, description: 'Signed out' },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'get',
    path: '/v1/me',
    tag: 'me',
    summary: 'The caller',
    auth: 'required',
    success: { status: 200, description: 'The user', schema: userDtoSchema },
    errors: ['UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'patch',
    path: '/v1/me',
    tag: 'me',
    summary: 'Renames the caller',
    auth: 'required',
    body: updateMeBodySchema,
    success: { status: 200, description: 'The user', schema: userDtoSchema },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'delete',
    path: '/v1/me',
    tag: 'me',
    summary: 'Anonymizes the account of the caller',
    auth: 'required',
    success: { status: 204, description: 'Anonymized' },
    errors: ['UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'get',
    path: '/v1/puzzles',
    tag: 'puzzles',
    summary: 'Published puzzles',
    auth: 'required',
    query: listPuzzlesQuerySchema,
    success: {
      status: 200,
      description: 'The catalogue',
      schema: puzzleListSchema,
    },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'get',
    path: '/v1/puzzles/{id}',
    tag: 'puzzles',
    summary: 'One published puzzle',
    auth: 'required',
    params: idParams,
    success: {
      status: 200,
      description: 'The puzzle',
      schema: puzzleDtoSchema,
    },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'NOT_FOUND', LIMITED],
  },
  {
    method: 'post',
    path: '/v1/rooms',
    tag: 'rooms',
    summary: 'Creates a room and makes the caller its host',
    auth: 'required',
    body: createRoomBodySchema,
    success: {
      status: 201,
      description: 'The room and the host',
      schema: joinedRoomSchema,
    },
    errors: [
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'NOT_FOUND',
      'TOO_MANY_ROOMS',
      LIMITED,
    ],
  },
  {
    method: 'post',
    path: '/v1/rooms/join',
    tag: 'rooms',
    summary: 'Joins a room by its code (accounts only)',
    auth: 'required',
    body: joinRoomBodySchema,
    success: {
      status: 201,
      description: 'The room and the participant',
      schema: joinedRoomSchema,
    },
    errors: [
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'FORBIDDEN',
      'CODE_INVALID',
      'REMOVED_FROM_ROOM',
      'ROOM_FULL',
      'ROOM_CLOSED',
      LIMITED,
    ],
  },
  {
    method: 'get',
    path: '/v1/rooms/mine',
    tag: 'rooms',
    summary: 'Rooms of the caller, newest first',
    auth: 'required',
    query: listMyRoomsQuerySchema,
    success: {
      status: 200,
      description: 'A page of rooms',
      schema: myRoomsPageSchema,
    },
    errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', LIMITED],
  },
  {
    method: 'get',
    path: '/v1/rooms/{id}',
    tag: 'rooms',
    summary: 'A room, with its code, for a member',
    auth: 'required',
    params: idParams,
    success: { status: 200, description: 'The room', schema: roomDtoSchema },
    errors: MEMBER_ERRORS,
  },
  {
    method: 'get',
    path: '/v1/rooms/{id}/result',
    tag: 'rooms',
    summary: 'Final grid and summary of every player of a closed room',
    auth: 'required',
    params: idParams,
    success: {
      status: 200,
      description: 'The result',
      schema: roomResultSchema,
    },
    errors: [...MEMBER_ERRORS, 'ROOM_NOT_CLOSED'],
  },
  {
    method: 'get',
    path: '/v1/rooms/{id}/timelapse',
    tag: 'rooms',
    summary: 'Drawing events of a closed room, page by page',
    auth: 'required',
    params: idParams,
    query: timelapseQuerySchema,
    success: {
      status: 200,
      description: 'A page of events',
      schema: timelapseSchema,
    },
    errors: [...MEMBER_ERRORS, 'ROOM_NOT_CLOSED', 'JOURNAL_PURGED'],
  },
  {
    method: 'post',
    path: '/v1/rooms/{id}/rejoin',
    tag: 'rooms',
    summary: 'A member who left comes back',
    auth: 'required',
    params: idParams,
    success: {
      status: 200,
      description: 'The room and the participant',
      schema: joinedRoomSchema,
    },
    errors: [...MEMBER_ERRORS, 'ROOM_FULL', 'ROOM_CLOSED'],
  },
  {
    method: 'post',
    path: '/v1/rooms/{id}/leave',
    tag: 'rooms',
    summary: 'Leaves the room',
    auth: 'required',
    params: idParams,
    success: { status: 204, description: 'Left' },
    errors: [...MEMBER_ERRORS, 'ROOM_CLOSED'],
  },
  {
    method: 'post',
    path: '/v1/rooms/{id}/end',
    tag: 'rooms',
    summary: 'The host ends the room',
    auth: 'required',
    params: idParams,
    success: {
      status: 204,
      description: 'Closed, journal copied, result written',
    },
    errors: [...MEMBER_ERRORS, 'FORBIDDEN', 'ROOM_CLOSED'],
  },
  {
    method: 'post',
    path: '/v1/rooms/{id}/members/{participantId}/remove',
    tag: 'rooms',
    summary: 'The host removes a member',
    auth: 'required',
    params: memberParams,
    success: { status: 204, description: 'Removed' },
    errors: [...MEMBER_ERRORS, 'FORBIDDEN', 'NOT_FOUND', 'ROOM_CLOSED'],
  },
  {
    method: 'post',
    path: '/v1/rooms/{id}/invites',
    tag: 'invites',
    summary: 'The host creates an invitation link',
    auth: 'required',
    params: idParams,
    body: createInviteBodySchema,
    success: {
      status: 201,
      description: 'The invite, with its url (shown once)',
      schema: inviteDtoSchema,
    },
    errors: [...MEMBER_ERRORS, 'FORBIDDEN', 'ROOM_CLOSED'],
  },
  {
    method: 'get',
    path: '/v1/rooms/{id}/invites',
    tag: 'invites',
    summary: 'Invitations of a room, without their url',
    auth: 'required',
    params: idParams,
    success: {
      status: 200,
      description: 'The invites',
      schema: inviteListSchema,
    },
    errors: [...MEMBER_ERRORS, 'FORBIDDEN'],
  },
  {
    method: 'delete',
    path: '/v1/rooms/{id}/invites/{inviteId}',
    tag: 'invites',
    summary: 'Revokes an invitation (idempotent)',
    auth: 'required',
    params: inviteParams,
    success: { status: 204, description: 'Revoked' },
    errors: [...MEMBER_ERRORS, 'FORBIDDEN', 'NOT_FOUND'],
  },
  {
    method: 'get',
    path: '/v1/invites/{token}',
    tag: 'invites',
    summary: 'Preview of an invitation link',
    auth: 'public',
    params: tokenParams,
    success: {
      status: 200,
      description: 'The preview',
      schema: invitePreviewSchema,
    },
    errors: ['INVITE_INVALID', LIMITED],
  },
  {
    method: 'post',
    path: '/v1/invites/{token}/accept',
    tag: 'invites',
    summary: 'Accepts an invitation link, opening a guest session when needed',
    auth: 'optional',
    params: tokenParams,
    body: acceptInviteBodySchema,
    success: {
      status: 201,
      description:
        'The room, the participant and the session if one was opened',
      schema: acceptedInviteSchema,
    },
    errors: [
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'REMOVED_FROM_ROOM',
      'INVITE_INVALID',
      'ROOM_FULL',
      'ROOM_CLOSED',
      LIMITED,
    ],
  },
];

function responsesOf(route: Route): Responses {
  const responses: Responses = {
    [route.success.status]: {
      description: route.success.description,
      ...(route.success.schema === undefined ? {} : json(route.success.schema)),
    },
  };
  if (route.also !== undefined) {
    responses[route.also.status] = {
      description: route.also.description,
      ...json(route.also.schema),
    };
  }
  const byStatus = new Map<number, ErrorCode[]>();
  for (const code of route.errors) {
    const status = ERROR_HTTP_STATUS[code];
    const codes = byStatus.get(status) ?? [];
    codes.push(code);
    byStatus.set(status, codes);
  }
  for (const [status, codes] of byStatus) {
    responses[status] = {
      description: `Error codes: ${codes.join(', ')}`,
      ...json(errorBodySchema),
    };
  }
  return responses;
}

function securityOf(auth: Auth) {
  if (auth === 'public') return {};
  // An optional session: no token is fine, a token that is present must be valid.
  return {
    security:
      auth === 'optional' ? [{}, { bearerAuth: [] }] : [{ bearerAuth: [] }],
  };
}

/** The REST contract, built from the zod schemas that the server itself validates with. */
export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  for (const route of ROUTES) {
    // @ts-ignore
    registry.registerPath({
      method: route.method,
      path: route.path,
      tags: [route.tag],
      summary: route.summary,
      ...securityOf(route.auth),
      request: {
        ...(route.params === undefined ? {} : { params: route.params }),
        ...(route.query === undefined ? {} : { query: route.query }),
        ...(route.body === undefined ? {} : { body: json(route.body) }),
      },
      responses: responsesOf(route),
    });
  }

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Irodori API',
      version: '0.0.1',
      description:
        'REST contract of the Irodori back-end. The real time protocol (Socket.IO) is described in docs/protocol.md.',
    },
  });
}

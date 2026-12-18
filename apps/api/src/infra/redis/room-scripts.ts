import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import {
  type CellWrite,
  cellWriteSchema,
  luaArray,
} from '../../common/script-replies.js';
import { RedisService } from './redis.service.js';
import { roomKeys } from './room-keys.js';

const SCRIPT_NAMES = ['paint', 'undo', 'append_event'] as const;
type ScriptName = (typeof SCRIPT_NAMES)[number];

const SCRIPTS_DIR = join(import.meta.dirname, 'scripts');

/** Redis has no `require`: every script is the shared prelude plus its own body. */
function readScript(name: ScriptName): string {
  const prelude = readFileSync(join(SCRIPTS_DIR, 'prelude.lua'), 'utf8');
  const body = readFileSync(join(SCRIPTS_DIR, `${name}.lua`), 'utf8');
  return `${prelude}\n${body}`;
}

/** The script cache of Redis is empty after every restart of Redis. */
function isNoScript(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('NOSCRIPT');
}

export interface ScriptRejection {
  kind: 'rejected';
  code: string;
}

export type PaintOutcome =
  | ScriptRejection
  | { kind: 'duplicate'; seq: number | null }
  | { kind: 'noop' }
  | {
      kind: 'applied';
      seq: number;
      epoch: number;
      correct: number;
      cells: CellWrite[];
    };

export type UndoOutcome =
  | ScriptRejection
  | { kind: 'duplicate'; seq: number; restored: number }
  | {
      kind: 'applied';
      seq: number;
      epoch: number;
      correct: number;
      actionId: string;
      cells: CellWrite[];
      restored: number;
    };

export type AppendOutcome =
  | ScriptRejection
  | {
      kind: 'applied';
      seq: number;
      epoch: number;
      payload: Record<string, unknown>;
    };

export interface PaintScriptInput {
  opId: string;
  actionId: string;
  nowMs: number;
  cells: readonly CellWrite[];
  undoStackSize: number;
  ledgerTtlS: number;
  opTtlS: number;
}

export interface UndoScriptInput {
  opId: string;
  nowMs: number;
  opTtlS: number;
}

export interface AppendScriptInput {
  type: string;
  payload: Record<string, unknown>;
  nowMs: number;
  newStatus?: string;
}

const rejectedSchema = z.strictObject({
  ok: z.literal(false),
  code: z.string(),
});

const paintReplySchema = z.union([
  rejectedSchema,
  z.strictObject({
    ok: z.literal(true),
    duplicate: z.literal(true),
    seq: z.number().int().nullable(),
  }),
  z.strictObject({ ok: z.literal(true), seq: z.null() }),
  z.strictObject({
    ok: z.literal(true),
    seq: z.number().int(),
    epoch: z.number().int(),
    correct: z.number().int(),
    cells: luaArray(cellWriteSchema),
  }),
]);

const undoReplySchema = z.union([
  rejectedSchema,
  z.strictObject({
    ok: z.literal(true),
    duplicate: z.literal(true),
    seq: z.number().int(),
    restored: z.number().int(),
  }),
  z.strictObject({
    ok: z.literal(true),
    seq: z.number().int(),
    epoch: z.number().int(),
    correct: z.number().int(),
    actionId: z.string(),
    cells: luaArray(cellWriteSchema),
    restored: z.number().int(),
  }),
]);

const appendReplySchema = z.union([
  rejectedSchema,
  z.strictObject({
    ok: z.literal(true),
    seq: z.number().int(),
    epoch: z.number().int(),
    payload: z.record(z.string(), z.unknown()),
  }),
]);

/**
 * Typed access to the three atomic scripts that write the live state of a room.
 * Scripts are loaded once and called by EVALSHA, and loaded again (once) when
 * Redis lost its script cache. Replies are parsed, never trusted.
 */
@Injectable()
export class RoomScripts implements OnModuleInit {
  private readonly sources: Record<ScriptName, string> = {
    paint: readScript('paint'),
    undo: readScript('undo'),
    append_event: readScript('append_event'),
  };
  private readonly shas = new Map<ScriptName, string>();

  constructor(private readonly redis: RedisService) {}

  async onModuleInit(): Promise<void> {
    await Promise.all(SCRIPT_NAMES.map((name) => this.load(name)));
  }

  async paint(
    roomId: string,
    participantId: string,
    input: PaintScriptInput,
  ): Promise<PaintOutcome> {
    const keys = roomKeys(roomId);
    const reply = paintReplySchema.parse(
      await this.run(
        'paint',
        [
          keys.meta,
          keys.grid,
          keys.target,
          keys.cellSeq,
          keys.events,
          keys.acts(participantId),
          keys.act(participantId, input.actionId),
          keys.last(participantId),
          keys.op(participantId, input.opId),
        ],
        [
          participantId,
          input.actionId,
          input.nowMs,
          JSON.stringify(input.cells),
          input.undoStackSize,
          input.ledgerTtlS,
          input.opTtlS,
        ],
      ),
    );
    if (!reply.ok) return { kind: 'rejected', code: reply.code };
    if ('duplicate' in reply) return { kind: 'duplicate', seq: reply.seq };
    if (reply.seq === null) return { kind: 'noop' };
    return {
      kind: 'applied',
      seq: reply.seq,
      epoch: reply.epoch,
      correct: reply.correct,
      cells: reply.cells,
    };
  }

  async undo(
    roomId: string,
    participantId: string,
    input: UndoScriptInput,
  ): Promise<UndoOutcome> {
    const keys = roomKeys(roomId);
    const reply = undoReplySchema.parse(
      await this.run(
        'undo',
        [
          keys.meta,
          keys.grid,
          keys.target,
          keys.cellSeq,
          keys.events,
          keys.acts(participantId),
          keys.op(participantId, input.opId),
        ],
        [
          participantId,
          input.nowMs,
          keys.actPrefix(participantId),
          input.opTtlS,
        ],
      ),
    );
    if (!reply.ok) return { kind: 'rejected', code: reply.code };
    if ('duplicate' in reply) {
      return { kind: 'duplicate', seq: reply.seq, restored: reply.restored };
    }
    return {
      kind: 'applied',
      seq: reply.seq,
      epoch: reply.epoch,
      correct: reply.correct,
      actionId: reply.actionId,
      cells: reply.cells,
      restored: reply.restored,
    };
  }

  async append(
    roomId: string,
    participantId: string | null,
    input: AppendScriptInput,
  ): Promise<AppendOutcome> {
    const keys = roomKeys(roomId);
    const reply = appendReplySchema.parse(
      await this.run(
        'append_event',
        [keys.meta, keys.events],
        [
          input.type,
          participantId ?? '',
          JSON.stringify(input.payload),
          input.nowMs,
          input.newStatus ?? '',
        ],
      ),
    );
    if (!reply.ok) return { kind: 'rejected', code: reply.code };
    return {
      kind: 'applied',
      seq: reply.seq,
      epoch: reply.epoch,
      payload: reply.payload,
    };
  }

  private async load(name: ScriptName): Promise<string> {
    const sha = await this.redis.client.call(
      'SCRIPT',
      'LOAD',
      this.sources[name],
    );
    if (typeof sha !== 'string') {
      throw new Error(`Redis did not return a digest for the script ${name}`);
    }
    this.shas.set(name, sha);
    return sha;
  }

  private async run(
    name: ScriptName,
    keys: string[],
    args: (string | number)[],
  ): Promise<unknown> {
    const client = this.redis.client;
    const sha = this.shas.get(name) ?? (await this.load(name));
    let reply: unknown;
    try {
      reply = await client.evalsha(sha, keys.length, ...keys, ...args);
    } catch (error) {
      if (!isNoScript(error)) throw error;
      const reloaded = await this.load(name);
      reply = await client.evalsha(reloaded, keys.length, ...keys, ...args);
    }
    if (typeof reply !== 'string') {
      throw new Error(`The script ${name} did not return a JSON string`);
    }
    const json: unknown = JSON.parse(reply);
    return json;
  }
}

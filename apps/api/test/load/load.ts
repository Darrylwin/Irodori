import { randomInt, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { io, type Socket } from 'socket.io-client';
import { z } from 'zod';
import { decodeGrid } from '../../src/common/grid-codec.js';
import {
  joinAckSchema,
  paintAckSchema,
} from '../../src/protocol/realtime.schemas.js';

/**
 * Load test against a running server (see the README):
 *   LOAD_BASE_URL, LOAD_CLIENTS (1 to 5), LOAD_RATE (batches per second and per
 *   client), LOAD_DURATION_S, LOAD_BATCH_CELLS, DATABASE_URL (to read the journal),
 *   LOAD_LATENCY_CHECKS (false: the latency objectives are reported but not enforced).
 * It measures what the clients see (latency of the acknowledgements) and what
 * the database holds (flush delay, lost events). Objectives: ADR 025.
 * The correctness checks (no failed command, no lost event, contiguous journal)
 * always apply. The latency checks depend on the machine: the CI runs the short
 * smoke variant without them.
 */

const P95_OBJECTIVE_MS = 50;
const FLUSH_LAG_OBJECTIVE_MS = 5_000;
const ACK_TIMEOUT_MS = 5_000;
// The flush loop runs every 250 ms: wait for it before reading the journal.
const SETTLE_MS = 3_000;

// Colors are emitted only on an interactive terminal, so that CI logs and
// redirected output stay free of escape sequences.
const useColor = process.stdout.isTTY && process.env['NO_COLOR'] === undefined;
const style =
  (code: string) =>
  (text: string): string =>
    useColor ? `\u001b[${code}m${text}\u001b[0m` : text;
const bold = style('1');
const dim = style('2');
const green = style('32');
const red = style('31');
const yellow = style('33');
const cyan = style('36');

interface ReportRow {
  label: string;
  value: string;
  tone?: (text: string) => string;
}

interface ReportSection {
  title: string;
  rows: ReportRow[];
}

// Padding is computed on the raw text: escape sequences must not count in widths.
function renderReport(sections: readonly ReportSection[]): string[] {
  const rows = sections.flatMap((section) => section.rows);
  const labelWidth = Math.max(...rows.map((row) => row.label.length));
  const valueWidth = Math.max(...rows.map((row) => row.value.length));
  const innerWidth = labelWidth + valueWidth + 3;
  const rule = (left: string, middle: string, right: string): string =>
    `${dim(left)}${dim('─'.repeat(labelWidth + 2))}${dim(middle)}${dim('─'.repeat(valueWidth + 2))}${dim(right)}`;
  const fullRule = (left: string, right: string): string =>
    `${dim(left)}${dim('─'.repeat(innerWidth + 2))}${dim(right)}`;
  const wall = dim('│');

  const lines: string[] = [];
  sections.forEach((section, index) => {
    lines.push(index === 0 ? fullRule('┌', '┐') : rule('├', '┴', '┤'));
    lines.push(
      `${wall} ${bold(cyan(section.title.padEnd(innerWidth)))} ${wall}`,
    );
    lines.push(rule('├', '┬', '┤'));
    for (const row of section.rows) {
      const tone = row.tone ?? ((text: string) => text);
      lines.push(
        `${wall} ${row.label.padEnd(labelWidth)} ${wall} ${tone(row.value.padStart(valueWidth))} ${wall}`,
      );
    }
  });
  lines.push(rule('└', '┴', '┘'));
  return lines;
}

function intFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const baseUrl = process.env['LOAD_BASE_URL'] ?? 'http://localhost:3000';
const clientCount = Math.min(intFromEnv('LOAD_CLIENTS', 5), 5);
const ratePerClient = intFromEnv('LOAD_RATE', 20);
const durationMs = intFromEnv('LOAD_DURATION_S', 300) * 1_000;
const batchCells = intFromEnv('LOAD_BATCH_CELLS', 4);
const enforceLatency = process.env['LOAD_LATENCY_CHECKS'] !== 'false';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required to read the journal');
}

const authSchema = z.object({
  user: z.object({ id: z.string() }),
  accessToken: z.string(),
});
const puzzlesSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      width: z.number(),
      height: z.number(),
      colorCount: z.number(),
      targetGrid: z.string(),
    }),
  ),
});
const createdSchema = z.object({
  room: z.object({ id: z.string() }),
  participant: z.object({ id: z.string() }),
});
const inviteSchema = z.object({ url: z.string() });
const acceptedSchema = z.object({
  participant: z.object({ id: z.string() }),
  auth: z.object({ accessToken: z.string() }),
});

interface Options {
  token?: string;
  body?: unknown;
}

async function request(
  method: 'GET' | 'POST',
  path: string,
  options: Options = {},
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token === undefined
        ? {}
        : { Authorization: `Bearer ${options.token}` }),
    },
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
}

async function call<T extends z.ZodType>(
  schema: T,
  method: 'GET' | 'POST',
  path: string,
  options: Options = {},
): Promise<z.output<T>> {
  const response = await request(method, path, options);
  if (!response.ok) {
    throw new Error(
      `${method} ${path} answered ${response.status}: ${await response.text()}`,
    );
  }
  const body: unknown = await response.json();
  return schema.parse(body);
}

interface Player {
  token: string;
  participantId: string;
  socket: Socket;
}

function connect(token: string): Promise<Socket> {
  const socket = io(`${baseUrl}/play`, {
    transports: ['websocket'],
    auth: { token },
    forceNew: true,
    reconnection: false,
  });
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => {
      resolve(socket);
    });
    socket.once('connect_error', reject);
  });
}

interface Stats {
  sent: number;
  applied: number;
  noop: number;
  failures: Map<string, number>;
  latencies: number[];
}

function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(
    sorted.length - 1,
    Math.max(Math.ceil(fraction * sorted.length) - 1, 0),
  );
  return sorted[index] ?? 0;
}

function fail(stats: Stats, key: string): void {
  stats.failures.set(key, (stats.failures.get(key) ?? 0) + 1);
}

async function sendBatch(
  player: Player,
  cells: [number, number][],
  stats: Stats,
): Promise<void> {
  const sentAt = performance.now();
  try {
    const answer: unknown = await player.socket
      .timeout(ACK_TIMEOUT_MS)
      .emitWithAck('cells.paint', {
        v: 1,
        opId: randomUUID(),
        actionId: randomUUID(),
        cells,
      });
    const ack = paintAckSchema.parse(answer);
    stats.latencies.push(performance.now() - sentAt);
    if (!ack.ok) fail(stats, ack.code);
    else if (ack.seq === null) stats.noop += 1;
    else stats.applied += 1;
  } catch {
    fail(stats, 'TIMEOUT_OR_PROTOCOL');
  }
}

async function main(): Promise<void> {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const players: Player[] = [];
  try {
    // Setup: one room, `clientCount` players seated through an invitation link.
    const host = await call(authSchema, 'POST', '/v1/auth/guest', {
      body: { displayName: 'Load host' },
    });
    const catalogue = await call(puzzlesSchema, 'GET', '/v1/puzzles', {
      token: host.accessToken,
    });
    const puzzle = catalogue.items.toSorted(
      (a, b) => b.width * b.height - a.width * a.height,
    )[0];
    if (puzzle === undefined) throw new Error('The catalogue is empty');
    const paintable = Array.from(decodeGrid(puzzle.targetGrid)).flatMap(
      (color, index) => (color === 0 ? [] : [index]),
    );

    const created = await call(createdSchema, 'POST', '/v1/rooms', {
      token: host.accessToken,
      body: { puzzleId: puzzle.id, maxPlayers: Math.max(clientCount, 1) },
    });
    const roomId = created.room.id;
    const accounts = [
      { token: host.accessToken, participantId: created.participant.id },
    ];
    if (clientCount > 1) {
      const invite = await call(
        inviteSchema,
        'POST',
        `/v1/rooms/${roomId}/invites`,
        { token: host.accessToken, body: {} },
      );
      const inviteToken = invite.url.split('/i/').at(-1) ?? '';
      for (let n = 2; n <= clientCount; n += 1) {
        const accepted = await call(
          acceptedSchema,
          'POST',
          `/v1/invites/${inviteToken}/accept`,
          { body: { displayName: `Load ${n}` } },
        );
        accounts.push({
          token: accepted.auth.accessToken,
          participantId: accepted.participant.id,
        });
      }
    }
    for (const account of accounts) {
      const socket = await connect(account.token);
      const answer: unknown = await socket
        .timeout(ACK_TIMEOUT_MS)
        .emitWithAck('room.join', { v: 1, roomId });
      const ack = joinAckSchema.parse(answer);
      if (!ack.ok) throw new Error(`room.join refused: ${ack.code}`);
      players.push({ ...account, socket });
    }

    // Run: every client sends a batch every 1000 / rate ms, without waiting for the answer.
    const stats: Stats = {
      sent: 0,
      applied: 0,
      noop: 0,
      failures: new Map(),
      latencies: [],
    };
    const pending: Promise<void>[] = [];
    const intervalMs = 1_000 / ratePerClient;
    const size = Math.min(batchCells, paintable.length);

    const pickBatch = (): [number, number][] => {
      const chosen = new Set<number>();
      while (chosen.size < size) {
        const cell = paintable[randomInt(paintable.length)];
        if (cell === undefined) throw new Error('No paintable cell');
        chosen.add(cell);
      }
      return Array.from(chosen, (cell): [number, number] => [
        cell,
        1 + randomInt(puzzle.colorCount),
      ]);
    };

    const drive = async (player: Player): Promise<void> => {
      const startedAt = performance.now();
      for (let n = 0; performance.now() - startedAt < durationMs; n += 1) {
        const wait = startedAt + n * intervalMs - performance.now();
        if (wait > 0) await sleep(wait);
        stats.sent += 1;
        pending.push(sendBatch(player, pickBatch(), stats));
      }
    };

    console.log(
      `\n${bold('Load test')} ${dim('·')} ${clientCount} clients × ${ratePerClient} batches/s × ${size} cells ${dim('·')} ${durationMs / 1_000} s ${dim('·')} ${baseUrl}\n`,
    );
    await Promise.all(players.map((player) => drive(player)));
    await Promise.all(pending);

    // Journal: let the flush loop catch up, end the room, read what PostgreSQL holds.
    await sleep(SETTLE_MS);
    const ended = await request('POST', `/v1/rooms/${roomId}/end`, {
      token: host.accessToken,
    });
    if (ended.status !== 204 && ended.status !== 409) {
      throw new Error(`POST end answered ${ended.status}`);
    }

    const countSchema = z.array(
      z.object({
        events: z.coerce.number(),
        lastSeq: z.coerce.number(),
        painted: z.coerce.number(),
      }),
    );
    const [counts] = countSchema.parse(
      await prisma.$queryRaw`
        SELECT count(*)::int AS events,
          coalesce(max(seq), 0)::int AS "lastSeq",
          (count(*) FILTER (WHERE type = 'CELLS_PAINTED'))::int AS painted
        FROM room_events WHERE room_id = ${roomId}::uuid`,
    );
    const lagSchema = z.array(
      z.object({
        p50: z.coerce.number(),
        p95: z.coerce.number(),
        max: z.coerce.number(),
      }),
    );
    const [lag] = lagSchema.parse(
      await prisma.$queryRaw`
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY lag) AS p50,
               percentile_cont(0.95) WITHIN GROUP (ORDER BY lag) AS p95,
          max(lag) AS max
        FROM (
          SELECT (EXTRACT(EPOCH FROM (persisted_at - occurred_at)) * 1000)::float8 AS lag
          FROM room_events
          WHERE room_id = ${roomId}::uuid AND type = 'CELLS_PAINTED'
          ) AS lags`,
    );
    if (counts === undefined || lag === undefined) {
      throw new Error('The journal query returned nothing');
    }

    // Report.
    const sorted = stats.latencies.toSorted((a, b) => a - b);
    const p50 = percentile(sorted, 0.5);
    const p95 = percentile(sorted, 0.95);
    const p99 = percentile(sorted, 0.99);
    const failureCount = Array.from(stats.failures.values()).reduce(
      (total, n) => total + n,
      0,
    );
    const failures = Array.from(stats.failures.entries())
      .map(([code, n]) => `${code}: ${n}`)
      .join(', ');
    const lost = stats.applied - counts.painted;
    const contiguous = counts.events === counts.lastSeq;

    const correctness = [
      { name: 'no failed command', ok: failureCount === 0 },
      { name: 'no lost event', ok: lost === 0 },
      { name: 'journal contiguous', ok: contiguous },
    ];
    const latency = [
      { name: `ack p95 < ${P95_OBJECTIVE_MS} ms`, ok: p95 < P95_OBJECTIVE_MS },
      {
        name: `flush delay p95 < ${FLUSH_LAG_OBJECTIVE_MS} ms`,
        ok: lag.p95 < FLUSH_LAG_OBJECTIVE_MS,
      },
    ];

    // A correctness miss is always red; a latency miss is red only when enforced.
    const correctnessTone = (ok: boolean): ((text: string) => string) =>
      ok ? green : red;
    const latencyTone = (ok: boolean): ((text: string) => string) =>
      ok ? green : enforceLatency ? red : yellow;

    const report = renderReport([
      {
        title: 'Traffic',
        rows: [
          { label: 'Batches sent', value: String(stats.sent) },
          { label: 'Applied (seq returned)', value: String(stats.applied) },
          { label: 'No-op (seq null)', value: String(stats.noop) },
          {
            label: 'Failures',
            value: failures === '' ? 'none' : failures,
            tone: correctnessTone(failures === ''),
          },
        ],
      },
      {
        title: 'Latency',
        rows: [
          {
            label: 'Ack p50 / p95 / p99',
            value: `${p50.toFixed(1)} / ${p95.toFixed(1)} / ${p99.toFixed(1)} ms`,
            tone: latencyTone(p95 < P95_OBJECTIVE_MS),
          },
          {
            label: 'Flush delay p50 / p95 / max',
            value: `${lag.p50.toFixed(0)} / ${lag.p95.toFixed(0)} / ${lag.max.toFixed(0)} ms`,
            tone: latencyTone(lag.p95 < FLUSH_LAG_OBJECTIVE_MS),
          },
        ],
      },
      {
        title: 'Journal (PostgreSQL)',
        rows: [
          { label: 'Painting events', value: String(counts.painted) },
          {
            label: 'Events / last seq',
            value: `${counts.events} / ${counts.lastSeq}`,
            tone: correctnessTone(contiguous),
          },
          {
            label: 'Events lost',
            value: String(lost),
            tone: correctnessTone(lost === 0),
          },
        ],
      },
    ]);

    console.log(report.join('\n'));
    console.log('');
    for (const check of correctness) {
      console.log(
        check.ok
          ? `  ${green('✔ PASS')}  ${check.name}`
          : `  ${red('✘ FAIL')}  ${check.name}`,
      );
    }
    for (const check of latency) {
      if (check.ok) console.log(`  ${green('✔ PASS')}  ${check.name}`);
      else if (enforceLatency) console.log(`  ${red('✘ FAIL')}  ${check.name}`);
      else console.log(`  ${yellow('● INFO')}  ${check.name}`);
    }

    const all = [...correctness, ...latency];
    const passed = all.filter((check) => check.ok).length;
    console.log(`\n${bold(`${passed}/${all.length} objectives met`)}`);
    if (!enforceLatency) {
      console.log(
        dim(
          'Latency objectives are reported but not enforced (LOAD_LATENCY_CHECKS=false).',
        ),
      );
    }
    console.log('');

    const failed =
      correctness.some((check) => !check.ok) ||
      (enforceLatency && latency.some((check) => !check.ok));
    if (failed) process.exitCode = 1;
  } finally {
    for (const player of players) player.socket.close();
    await prisma.$disconnect();
  }
}

await main();

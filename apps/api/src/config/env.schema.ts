import { z } from 'zod';

const positiveInt = (fallback: number) =>
  z.coerce.number().int().positive().default(fallback);

/**
 * Reverse proxies in front of the API. "true" is refused: it trusts the whole
 * X-Forwarded-For chain, so any client could spoof its address and escape the
 * per-IP rate limits. Express fails at startup on an invalid subnet.
 */
const trustProxySchema = z
  .string()
  .default('false')
  .transform((raw, ctx): boolean | number | string[] => {
    const value = raw.trim();
    if (value === '' || value === 'false') return false;
    if (value === 'true') {
      ctx.addIssue({
        code: 'custom',
        message:
          'use a number of trusted hops or a list of subnets, never "true"',
      });
      return z.NEVER;
    }
    if (/^\d+$/.test(value)) return Number(value);
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  });

const booleanFlag = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true');

/**
 * Single source of configuration.
 * Every constant can be overridden by an environment variable of the same name.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: positiveInt(3000),
  APP_DOMAIN: z.string().min(1).default('localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    ),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  RATE_LIMIT_ENABLED: booleanFlag('true'),
  // Starts the Redis restart guard and the flush loop with the application.
  // Only the integration tests that drive the journal by hand switch it off.
  JOURNAL_ENABLED: booleanFlag('true'),
  // Starts the bot and the periodic jobs with the application.
  // Only the tests that drive them by hand switch it off.
  JOBS_ENABLED: booleanFlag('true'),

  TRUST_PROXY: trustProxySchema,
  LOGIN_FAIL_LIMIT_PER_IP: positiveInt(5),
  LOGIN_FAIL_LIMIT_PER_EMAIL: positiveInt(20),
  LOGIN_FAIL_WINDOW_S: positiveInt(900),
  REFRESH_REUSE_WINDOW_S: positiveInt(86_400),

  MAX_PLAYERS: positiveInt(5),
  MAX_BATCH_CELLS: positiveInt(64),
  UNDO_STACK_SIZE: positiveInt(20),
  ACTION_LEDGER_TTL_S: positiveInt(86_400),
  OP_DEDUPE_TTL_S: positiveInt(120),
  DELTA_RESYNC_MAX_EVENTS: positiveInt(2_000),
  FLUSH_BATCH_SIZE: positiveInt(500),
  FLUSH_INTERVAL_MS: positiveInt(250),
  BOT_CELLS_PER_SECOND: positiveInt(6),
  BOT_ZONE_RADIUS: positiveInt(8),
  CURSOR_MAX_PER_S: positiveInt(10),
  PRESENCE_REFRESH_MS: positiveInt(15_000),
  PRESENCE_TTL_MS: positiveInt(45_000),
  BOT_GRACE_MS: positiveInt(30_000),
  HOST_TRANSFER_GRACE_MS: positiveInt(60_000),
  PARTICIPANT_TIMEOUT_MS: positiveInt(1_800_000),
  ROOM_IDLE_EXPIRY_MS: positiveInt(86_400_000),
  ROOM_REDIS_TTL_AFTER_CLOSE_S: positiveInt(3_600),
  JOURNAL_RETENTION_DAYS: positiveInt(30),
  GUEST_INACTIVITY_DAYS: positiveInt(90),
  INVITE_DEFAULT_TTL_H: positiveInt(24),
  INVITE_MAX_TTL_H: positiveInt(168),
  ACCESS_TOKEN_TTL_MIN: positiveInt(15),
  SESSION_TTL_DAYS_ACCOUNT: positiveInt(30),
  SESSION_TTL_DAYS_GUEST: positiveInt(90),
  SWEEP_FAST_MS: positiveInt(5_000),
  SWEEP_SLOW_MS: positiveInt(60_000),
});

export type AppConfig = z.infer<typeof envSchema>;

export function parseEnv(env: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}

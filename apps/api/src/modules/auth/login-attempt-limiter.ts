import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import { sha256Hex } from '../../common/hash.js';
import { ConfigService } from '../../config/config.service.js';
import {
  FixedWindowLimiter,
  type WindowState,
} from '../../infra/redis/fixed-window-limiter.js';

/**
 * Counts FAILED logins only, so that normal use never gets blocked.
 * Two counters: e-mail plus address (stops one client from guessing), and
 * e-mail alone with a higher ceiling (stops a guess spread over many addresses).
 * Limit: 20 failures from anyone lock an account for the window. This is the
 * usual trade-off against distributed guessing.
 */
@Injectable()
export class LoginAttemptLimiter {
  constructor(
    private readonly limiter: FixedWindowLimiter,
    private readonly config: ConfigService,
  ) {}

  async assertAllowed(email: string, ip: string): Promise<void> {
    const { LOGIN_FAIL_LIMIT_PER_IP, LOGIN_FAIL_LIMIT_PER_EMAIL } =
      this.config.values;
    const keys = this.keys(email, ip);

    const pair = await this.limiter.peek(keys.pair);
    if (pair.count >= LOGIN_FAIL_LIMIT_PER_IP) throw this.tooMany(pair);
    const account = await this.limiter.peek(keys.account);
    if (account.count >= LOGIN_FAIL_LIMIT_PER_EMAIL)
      throw this.tooMany(account);
  }

  async recordFailure(email: string, ip: string): Promise<void> {
    const {
      LOGIN_FAIL_LIMIT_PER_IP,
      LOGIN_FAIL_LIMIT_PER_EMAIL,
      LOGIN_FAIL_WINDOW_S,
    } = this.config.values;
    const keys = this.keys(email, ip);
    await this.limiter.hit(
      keys.pair,
      LOGIN_FAIL_LIMIT_PER_IP,
      LOGIN_FAIL_WINDOW_S,
    );
    await this.limiter.hit(
      keys.account,
      LOGIN_FAIL_LIMIT_PER_EMAIL,
      LOGIN_FAIL_WINDOW_S,
    );
  }

  /** Whoever knows the password is the owner: his typos must not lock him out. */
  async recordSuccess(email: string, ip: string): Promise<void> {
    const keys = this.keys(email, ip);
    await this.limiter.reset(keys.pair, keys.account);
  }

  private keys(email: string, ip: string) {
    return {
      pair: `rl:login:fail:pair:${sha256Hex(`${email}|${ip}`)}`,
      account: `rl:login:fail:email:${sha256Hex(email)}`,
    };
  }

  private tooMany(state: WindowState): AppError {
    return new AppError(
      'RATE_LIMITED',
      'Too many failed attempts, try again later',
      {
        retryAfterSeconds: Math.max(state.retryAfterSeconds, 1),
      },
    );
  }
}

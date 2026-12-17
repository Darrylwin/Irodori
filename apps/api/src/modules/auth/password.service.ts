import { Injectable, type OnModuleInit } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { randomToken } from '../../common/ids.js';

// OWASP recommendation for argon2id: 19 MiB, 2 iterations, 1 lane.
const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService implements OnModuleInit {
  private decoyHash = '';

  async onModuleInit(): Promise<void> {
    this.decoyHash = await this.hash(randomToken());
  }

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  /** A malformed stored hash is a data bug: it throws instead of answering "wrong password". */
  verify(storedHash: string, password: string): Promise<boolean> {
    return verify(storedHash, password);
  }

  /**
   * Spends the time of a real verification when the e-mail is unknown, so that
   * the response time does not reveal which e-mails have an account.
   */
  async spendVerificationTime(password: string): Promise<void> {
    await verify(this.decoyHash, password);
  }
}

import { Injectable } from '@nestjs/common';
import { type AppConfig, parseEnv } from './env.schema.js';

/** Parses the environment once at startup: an invalid configuration stops the process. */
@Injectable()
export class ConfigService {
  readonly values: AppConfig = parseEnv(process.env);
}

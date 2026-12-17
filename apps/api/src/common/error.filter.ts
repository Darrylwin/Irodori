import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { toErrorResponse } from './error-mapper.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(AllExceptionsFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    // Socket.IO errors are translated by the gateway (acks), not here.
    if (host.getType() !== 'http') return;

    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const { status, body, unexpected, retryAfterSeconds } =
      toErrorResponse(exception);

    if (unexpected) {
      this.logger.error(
        { err: exception, method: request.method, path: request.path },
        'Unhandled exception',
      );
    }
    if (retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(retryAfterSeconds));
    }
    response.status(status).json(body);
  }
}

import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentAuth, MaybeAuth } from '../../common/auth-context.js';
import type { AuthContext } from '../../common/auth-context.js';
import { OptionalAuth, Public } from '../../common/auth-mode.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import {
  guestBodySchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
} from '../../protocol/auth.schemas.js';
import type {
  GuestBody,
  LoginBody,
  RefreshBody,
  RegisterBody,
} from '../../protocol/auth.schemas.js';
import type { AuthResponse } from '../../protocol/dto.js';
import { AuthService } from './auth.service.js';

const MINUTE_MS = 60_000;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  @Post('guest')
  guest(
    @Body(new ZodValidationPipe(guestBodySchema)) body: GuestBody,
  ): Promise<AuthResponse> {
    return this.auth.createGuest(body.displayName);
  }

  @OptionalAuth()
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post('register')
  register(
    @Body(new ZodValidationPipe(registerBodySchema)) body: RegisterBody,
    @MaybeAuth() auth: AuthContext | undefined,
  ): Promise<AuthResponse> {
    return this.auth.register(body, auth);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  @HttpCode(200)
  @Post('login')
  login(
    @Body(new ZodValidationPipe(loginBodySchema)) body: LoginBody,
    @Ip() ip: string,
  ): Promise<AuthResponse> {
    return this.auth.login(body, ip);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(
    @Body(new ZodValidationPipe(refreshBodySchema)) body: RefreshBody,
  ): Promise<AuthResponse> {
    return this.auth.refresh(body.refreshToken);
  }

  @HttpCode(204)
  @Post('logout')
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(refreshBodySchema)) body: RefreshBody,
  ): Promise<void> {
    await this.auth.logout(auth.userId, body.refreshToken);
  }
}

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import type { AuthContext } from '../../common/auth-context.js';
import { AppError } from '../../common/errors.js';
import { ConfigService } from '../../config/config.service.js';
import { SessionDenylist } from '../../infra/redis/session-denylist.js';

const claimsSchema = z.object({
  sub: z.string().min(1),
  kind: z.enum(['GUEST', 'ACCOUNT']),
  sid: z.string().min(1),
});

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

/** Access tokens: JWT HS256, short lived, claims { sub: userId, kind, sid: sessionId }. */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly denylist: SessionDenylist,
  ) {}

  async signAccessToken(context: AuthContext): Promise<SignedAccessToken> {
    const exp =
      Math.floor(Date.now() / 1000) +
      this.config.values.ACCESS_TOKEN_TTL_MIN * 60;
    const token = await this.jwt.signAsync({
      sub: context.userId,
      kind: context.kind,
      sid: context.sessionId,
      exp,
    });
    return { token, expiresAt: new Date(exp * 1000) };
  }

  async verifyAccessToken(token: string): Promise<AuthContext> {
    const invalid = () =>
      new AppError('UNAUTHENTICATED', 'Invalid or expired token');

    let payload: unknown;
    try {
      // The algorithm is pinned in the module options: "none" and other secrets are refused.
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch {
      // Expected case (expired, forged, malformed): translated, not an incident.
      throw invalid();
    }
    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) throw invalid();
    if (await this.denylist.isDenied(claims.data.sid)) throw invalid();
    return {
      userId: claims.data.sub,
      kind: claims.data.kind,
      sessionId: claims.data.sid,
    };
  }
}

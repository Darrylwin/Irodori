import { Body, Controller, Delete, Get, HttpCode, Patch } from '@nestjs/common';
import { CurrentAuth } from '../../common/auth-context.js';
import type { AuthContext } from '../../common/auth-context.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { UserDto } from '../../protocol/dto.js';
import { updateMeBodySchema } from '../../protocol/auth.schemas.js';
import type { UpdateMeBody } from '../../protocol/auth.schemas.js';
import { UsersService } from './users.service.js';

@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  get(@CurrentAuth() auth: AuthContext): Promise<UserDto> {
    return this.users.get(auth.userId);
  }

  @Patch()
  update(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateMeBodySchema)) body: UpdateMeBody,
  ): Promise<UserDto> {
    return this.users.rename(auth.userId, body.displayName);
  }

  @Delete()
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.users.anonymize(auth.userId);
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentAuth } from '../../common/auth-context.js';
import type { AuthContext } from '../../common/auth-context.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type {
  InviteDto,
  JoinedRoomDto,
  MyRoomsPageDto,
  RoomDto,
  RoomResultDto,
  TimelapseDto,
} from '../../protocol/dto.js';
import {
  createInviteBodySchema,
  createRoomBodySchema,
  joinRoomBodySchema,
  listMyRoomsQuerySchema,
  timelapseQuerySchema,
  uuidParamSchema,
} from '../../protocol/rooms.schemas.js';
import type {
  CreateInviteBody,
  CreateRoomBody,
  JoinRoomBody,
  ListMyRoomsQuery,
  TimelapseQuery,
} from '../../protocol/rooms.schemas.js';
import { AccountOnlyGuard } from './account-only.guard.js';
import { AllowLeftMember, CurrentMember } from './room-access.js';
import type { Membership } from './room-access.js';
import { RoomHostGuard } from './room-host.guard.js';
import { RoomMemberGuard } from './room-member.guard.js';
import { RoomTimelapseService } from './room-timelapse.service.js';
import { RoomsService } from './rooms.service.js';

const MINUTE_MS = 60_000;
const uuidParam = () => new ZodValidationPipe(uuidParamSchema);

@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly timelapse: RoomTimelapseService,
  ) {}

  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createRoomBodySchema)) body: CreateRoomBody,
  ): Promise<JoinedRoomDto> {
    return this.rooms.create(auth, body);
  }

  @UseGuards(AccountOnlyGuard)
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @Post('join')
  join(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(joinRoomBodySchema)) body: JoinRoomBody,
  ): Promise<JoinedRoomDto> {
    return this.rooms.join(auth, body);
  }

  // Declared before ':id' so that "mine" is not read as an id.
  @Get('mine')
  mine(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listMyRoomsQuerySchema))
    query: ListMyRoomsQuery,
  ): Promise<MyRoomsPageDto> {
    return this.rooms.listMine(auth.userId, query);
  }

  @UseGuards(RoomMemberGuard)
  @Get(':id')
  get(@Param('id', uuidParam()) id: string): Promise<RoomDto> {
    return this.rooms.getRoom(id);
  }

  @AllowLeftMember()
  @UseGuards(RoomMemberGuard)
  @Get(':id/result')
  result(@Param('id', uuidParam()) id: string): Promise<RoomResultDto> {
    return this.rooms.getResult(id);
  }

  @AllowLeftMember()
  @UseGuards(RoomMemberGuard)
  @Get(':id/timelapse')
  replay(
    @Param('id', uuidParam()) id: string,
    @Query(new ZodValidationPipe(timelapseQuerySchema)) query: TimelapseQuery,
  ): Promise<TimelapseDto> {
    return this.timelapse.read(id, query);
  }

  @AllowLeftMember()
  @UseGuards(RoomMemberGuard)
  @HttpCode(200)
  @Post(':id/rejoin')
  rejoin(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuidParam()) id: string,
  ): Promise<JoinedRoomDto> {
    return this.rooms.rejoin(id, auth.userId);
  }

  @UseGuards(RoomMemberGuard)
  @HttpCode(204)
  @Post(':id/leave')
  async leave(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuidParam()) id: string,
  ): Promise<void> {
    await this.rooms.leave(id, auth.userId);
  }

  @UseGuards(RoomMemberGuard, RoomHostGuard)
  @HttpCode(204)
  @Post(':id/end')
  async end(
    @CurrentMember() member: Membership,
    @Param('id', uuidParam()) id: string,
  ): Promise<void> {
    await this.rooms.end(id, member.participantId);
  }

  @UseGuards(RoomMemberGuard, RoomHostGuard)
  @HttpCode(204)
  @Post(':id/members/:participantId/remove')
  async remove(
    @CurrentMember() member: Membership,
    @Param('id', uuidParam()) id: string,
    @Param('participantId', uuidParam()) participantId: string,
  ): Promise<void> {
    await this.rooms.removeMember(id, member.participantId, participantId);
  }

  @UseGuards(RoomMemberGuard, RoomHostGuard)
  @Post(':id/invites')
  createInvite(
    @CurrentMember() member: Membership,
    @Param('id', uuidParam()) id: string,
    @Body(new ZodValidationPipe(createInviteBodySchema)) body: CreateInviteBody,
  ): Promise<InviteDto> {
    return this.rooms.createInvite(id, member.participantId, body);
  }

  @UseGuards(RoomMemberGuard, RoomHostGuard)
  @Get(':id/invites')
  async listInvites(
    @Param('id', uuidParam()) id: string,
  ): Promise<{ items: InviteDto[] }> {
    return { items: await this.rooms.listInvites(id) };
  }

  @UseGuards(RoomMemberGuard, RoomHostGuard)
  @HttpCode(204)
  @Delete(':id/invites/:inviteId')
  async revokeInvite(
    @Param('id', uuidParam()) id: string,
    @Param('inviteId', uuidParam()) inviteId: string,
  ): Promise<void> {
    await this.rooms.revokeInvite(id, inviteId);
  }
}

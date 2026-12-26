import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { mapPage } from '../../../shared/pagination/cursor-page.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { InviteUserDto } from './dto/invite-user.dto.js';
import { ListUsersQuery } from './dto/list-users.query.js';
import { SetRolesDto } from './dto/roles.dto.js';
import { UserPageResponse, UserResponse } from './dto/user.response.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN)
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get()
  async list(@Query() query: ListUsersQuery): Promise<UserPageResponse> {
    return mapPage(await this.users.list(query), UserResponse.from);
  }

  @Get(':userId')
  async get(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<UserResponse> {
    return UserResponse.from(await this.users.get(userId));
  }

  /** Invites a new person, or adds an existing account to this institution (UC-11 4b). */
  @Post('invitations')
  async invite(@Body() dto: InviteUserDto): Promise<UserResponse> {
    return UserResponse.from(await this.invitations.invite(dto));
  }

  /** Sends a new invitation link to a member who has not accepted one, e.g. a person added by the SIS sync. */
  @Post(':userId/invitation')
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendInvitation(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.invitations.sendInvitation(userId);
  }

  @Put(':userId/roles')
  async setRoles(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SetRolesDto,
  ): Promise<UserResponse> {
    return UserResponse.from(await this.users.setRoles(userId, dto.roles));
  }

  @Post(':userId/deactivate')
  @HttpCode(HttpStatus.OK)
  async deactivate(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<UserResponse> {
    return UserResponse.from(await this.users.deactivate(userId));
  }

  @Post(':userId/activate')
  @HttpCode(HttpStatus.OK)
  async activate(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<UserResponse> {
    return UserResponse.from(await this.users.activate(userId));
  }

  @Delete(':userId/device-binding')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetDeviceBinding(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.users.resetDeviceBinding(userId);
  }
}

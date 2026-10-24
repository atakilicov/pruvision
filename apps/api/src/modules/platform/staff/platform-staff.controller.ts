import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../../shared/auth/decorators.js';
import { PlatformRole } from '../../../shared/auth/roles.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { PlatformStaff } from '../../identity/index.js';
import { AppointStaffDto } from './dto/platform-staff.dto.js';
import {
  AppointStaffResponse,
  PlatformStaffResponse,
} from './dto/platform-staff.response.js';

@ApiTags('Platform')
@ApiBearerAuth()
@PlatformRoles(PlatformRole.SUPERADMIN)
@Controller('platform/admins')
export class PlatformStaffController {
  constructor(
    private readonly staff: PlatformStaff,
    private readonly tenant: TenantContext,
  ) {}

  /** UC-19 step 4: System Admins and Superadmins, including pending invitations. */
  @Get()
  async list(): Promise<PlatformStaffResponse[]> {
    return (await this.staff.list()).map(PlatformStaffResponse.from);
  }

  @Post()
  async appoint(@Body() dto: AppointStaffDto): Promise<AppointStaffResponse> {
    return {
      outcome: await this.staff.appoint(this.tenant.user.userId, dto),
    };
  }

  /** 409 LAST_SUPERADMIN protects the last Superadmin. */
  @Delete(':userId/roles/:role')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('role', new ParseEnumPipe(PlatformRole)) role: PlatformRole,
  ): Promise<void> {
    await this.staff.revoke(this.tenant.user.userId, userId, role);
  }
}

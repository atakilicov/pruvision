import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../../shared/auth/decorators.js';
import { PlatformRole } from '../../../shared/auth/roles.js';
import {
  CreateInstitutionDto,
  InstitutionAdminDto,
  RenameInstitutionDto,
} from './dto/platform-institution.dto.js';
import { PlatformInstitutionResponse } from './dto/platform-institution.response.js';
import { PlatformInstitutionsService } from './platform-institutions.service.js';

@ApiTags('Platform')
@ApiBearerAuth()
@PlatformRoles(PlatformRole.SUPERADMIN)
@Controller('platform/institutions')
export class PlatformInstitutionsController {
  constructor(private readonly institutions: PlatformInstitutionsService) {}

  /** UC-19 step 1 (P02): every tenant with member and device counts. */
  @Get()
  async list(): Promise<PlatformInstitutionResponse[]> {
    return (await this.institutions.list()).map(
      PlatformInstitutionResponse.from,
    );
  }

  /** Steps 2–3: creates the tenant and invites its first Institution Admin. */
  @Post()
  async create(
    @Body() dto: CreateInstitutionDto,
  ): Promise<PlatformInstitutionResponse> {
    return PlatformInstitutionResponse.from(
      await this.institutions.create(dto),
    );
  }

  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformInstitutionResponse> {
    return PlatformInstitutionResponse.from(await this.institutions.get(id));
  }

  @Patch(':id')
  async rename(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameInstitutionDto,
  ): Promise<PlatformInstitutionResponse> {
    return PlatformInstitutionResponse.from(
      await this.institutions.rename(id, dto.name),
    );
  }

  /** 2a: members can no longer sign in or refresh; data is kept. */
  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  async suspend(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformInstitutionResponse> {
    return PlatformInstitutionResponse.from(
      await this.institutions.setStatus(id, 'SUSPENDED'),
    );
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  async reactivate(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformInstitutionResponse> {
    return PlatformInstitutionResponse.from(
      await this.institutions.setStatus(id, 'ACTIVE'),
    );
  }

  /** Invites another Institution Admin, e.g. when the first one has left. */
  @Post(':id/admins')
  @HttpCode(HttpStatus.NO_CONTENT)
  async appointAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InstitutionAdminDto,
  ): Promise<void> {
    await this.institutions.appointAdmin(id, dto);
  }
}

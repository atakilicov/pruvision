import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { UpdateSettingsDto } from './dto/institution.dto.js';
import {
  InstitutionResponse,
  InstitutionSettingsResponse,
} from './dto/institution.response.js';
import { InstitutionService } from './institution.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR, STUDENT } = InstitutionRole;

@ApiTags('Institution')
@ApiBearerAuth()
@Controller('institution')
export class InstitutionController {
  constructor(private readonly institution: InstitutionService) {}

  /** Name, status, time zone and language of the caller's institution. */
  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR, STUDENT)
  async get(): Promise<InstitutionResponse> {
    return InstitutionResponse.from(await this.institution.current());
  }

  @Get('settings')
  @Roles(INSTITUTION_ADMIN)
  async settings(): Promise<InstitutionSettingsResponse> {
    return InstitutionSettingsResponse.from(
      (await this.institution.current()).settings,
    );
  }

  /** UC-17 step 3 (retention) and UC-15 2a (device alert limit). */
  @Patch('settings')
  @Roles(INSTITUTION_ADMIN)
  async update(
    @Body() dto: UpdateSettingsDto,
  ): Promise<InstitutionSettingsResponse> {
    return InstitutionSettingsResponse.from(
      await this.institution.updateSettings(dto),
    );
  }
}

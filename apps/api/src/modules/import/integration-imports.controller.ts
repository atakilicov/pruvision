import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../../shared/auth/decorators.js';
import type { IntegrationPrincipal } from '../identity/index.js';
import { IntegrationImportDto } from './dto/import.dto.js';
import { ImportJobResponse } from './dto/import.response.js';
import { Integration, IntegrationKeyGuard } from './integration-key.guard.js';
import { type ImportAuthor, ImportsService } from './imports.service.js';

/** The same pipeline for the institution's information systems (UC-13, NFR-E1). */
@ApiTags('Integrations')
@ApiSecurity('apiKey')
@Public()
@UseGuards(IntegrationKeyGuard)
@Controller('integrations/imports')
export class IntegrationImportsController {
  constructor(private readonly imports: ImportsService) {}

  /** JSON rows with PRUVISION field names; validation (and with autoCommit the commit) runs in the background. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async submit(
    @Integration() principal: IntegrationPrincipal,
    @Body() dto: IntegrationImportDto,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(
      await this.imports.submitRows(
        author(principal),
        dto.entityType,
        dto.rows,
        dto.autoCommit,
      ),
    );
  }

  @Get(':id')
  async get(
    @Integration() principal: IntegrationPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(
      await this.imports.get(author(principal), id),
    );
  }
}

function author(principal: IntegrationPrincipal): ImportAuthor {
  return {
    institutionId: principal.institutionId,
    actor: { type: 'INTEGRATION', keyId: principal.keyId },
  };
}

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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { CreateApiKeyDto } from './dto/integration-key.dto.js';
import {
  ApiKeyResponse,
  CreatedApiKeyResponse,
} from './dto/integration-key.response.js';
import { IntegrationKeysService } from './integration-keys.service.js';

@ApiTags('Integrations')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN)
@Controller('integrations/api-keys')
export class IntegrationKeysController {
  constructor(private readonly keys: IntegrationKeysService) {}

  /** Creates a key for the institution's information system; the key is shown once. */
  @Post()
  async create(@Body() dto: CreateApiKeyDto): Promise<CreatedApiKeyResponse> {
    const { key, record } = await this.keys.create(dto.name);
    return { ...ApiKeyResponse.from(record), key };
  }

  @Get()
  async list(): Promise<ApiKeyResponse[]> {
    return (await this.keys.list()).map(ApiKeyResponse.from);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.keys.revoke(id);
  }
}

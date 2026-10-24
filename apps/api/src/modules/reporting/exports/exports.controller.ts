import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { CreateExportDto } from './dto/export.dto.js';
import { ExportResponse } from './dto/export.response.js';
import { ExportsService } from './exports.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports/exports')
@Roles(INSTITUTION_ADMIN, INSTRUCTOR)
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  /** Starts a CSV/PDF export; poll the export until it is READY (UC-10 step 4, UC-17). */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async create(@Body() dto: CreateExportDto): Promise<ExportResponse> {
    return ExportResponse.from(await this.exports.request(dto));
  }

  /** The caller's exports, newest first. */
  @Get()
  async list(): Promise<ExportResponse[]> {
    return (await this.exports.list()).map(ExportResponse.from);
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<ExportResponse> {
    return ExportResponse.from(await this.exports.get(id));
  }

  /** The file of a READY export; 409 EXPORT_NOT_READY or EXPORT_EXPIRED otherwise. */
  @Get(':id/file')
  @ApiProduces('text/csv', 'application/pdf')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async file(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const file = await this.exports.file(id);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.data.length,
    });
  }
}

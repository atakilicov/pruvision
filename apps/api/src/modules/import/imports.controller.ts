import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import {
  ImportMappingDto,
  ImportRowsQuery,
  UploadImportDto,
} from './dto/import.dto.js';
import {
  ImportJobResponse,
  ImportRowPageResponse,
  ImportRowResponse,
} from './dto/import.response.js';
import { type ImportAuthor, ImportsService } from './imports.service.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

@ApiTags('Imports')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN)
@Controller('imports')
export class ImportsController {
  constructor(
    private readonly imports: ImportsService,
    private readonly tenant: TenantContext,
  ) {}

  /** UC-13 steps 1–3: upload a CSV/XLSX file; returns detected columns and a proposed mapping (W05). */
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['entityType', 'file'],
      properties: {
        entityType: {
          type: 'string',
          enum: ['USERS', 'COURSES', 'ROOMS', 'ENROLLMENTS'],
        },
        file: {
          type: 'string',
          format: 'binary',
          description: '.csv or .xlsx, at most 10 MB',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES } }),
  )
  async upload(
    @Body() dto: UploadImportDto,
    @UploadedFile() file?: { originalname: string; buffer: Buffer },
  ): Promise<ImportJobResponse> {
    if (!file) {
      throw DomainError.invalid('FILE_REQUIRED', 'Attach the file as "file"');
    }
    return ImportJobResponse.from(
      await this.imports.upload(this.author(), dto.entityType, file),
    );
  }

  /** Recent imports, newest first. */
  @Get()
  async list(): Promise<ImportJobResponse[]> {
    return (await this.imports.list(this.author())).map((job) =>
      ImportJobResponse.from(job),
    );
  }

  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(await this.imports.get(this.author(), id));
  }

  /** Step 4: confirm or correct the mapping; validation runs in the background. */
  @Put(':id/mapping')
  @HttpCode(HttpStatus.ACCEPTED)
  async mapping(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportMappingDto,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(
      await this.imports.setMapping(this.author(), id, dto.mapping),
    );
  }

  /** Validation result per row (W06). */
  @Get(':id/rows')
  async rows(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ImportRowsQuery,
  ): Promise<ImportRowPageResponse> {
    const page = await this.imports.rows(this.author(), id, query);
    return {
      items: page.items.map(ImportRowResponse.from),
      nextCursor: page.nextCursor,
    };
  }

  /** Step 5: commit the valid rows in the background. 409 NOTHING_TO_COMMIT (4a). */
  @Post(':id/commit')
  @HttpCode(HttpStatus.ACCEPTED)
  async commit(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(await this.imports.commit(this.author(), id));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    return ImportJobResponse.from(await this.imports.cancel(this.author(), id));
  }

  /** SCN-06: rows that were not imported, with their errors, to fix in the source system. */
  @Get(':id/skipped-rows.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="skipped-rows.csv"')
  @ApiProduces('text/csv')
  @ApiOkResponse({ schema: { type: 'string' } })
  async skippedRows(@Param('id', ParseUUIDPipe) id: string): Promise<string> {
    return this.imports.skippedRowsCsv(this.author(), id);
  }

  private author(): ImportAuthor {
    return {
      institutionId: this.tenant.institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
    };
  }
}

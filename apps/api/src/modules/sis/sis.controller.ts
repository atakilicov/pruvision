import {
  Body,
  Controller,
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
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { ConnectionService } from './connection.service.js';
import {
  AssignSisSectionsDto,
  MergeSisSectionsDto,
  SaveSisConnectionDto,
  SetSisTermLinksDto,
} from './dto/connection.dto.js';
import {
  ListSisPushesQuery,
  ListSisSectionsQuery,
} from './dto/list-pushes.query.js';
import {
  SisConnectionResponse,
  SisPushResponse,
  SisRunResponse,
  SisSectionResponse,
  SisTermsResponse,
  SisTestResponse,
} from './dto/sis.response.js';
import { PushesService } from './push/pushes.service.js';
import { SectionsService } from './sections.service.js';
import { SyncService } from './sync/sync.service.js';

/** The institution's link to its student information system (sdd/sis-integration.md). */
@ApiTags('SIS integration')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN)
@Controller('integrations/sis')
export class SisController {
  constructor(
    private readonly connection: ConnectionService,
    private readonly sync: SyncService,
    private readonly sections: SectionsService,
    private readonly pushes: PushesService,
  ) {}

  @Get()
  async get(): Promise<SisConnectionResponse> {
    return SisConnectionResponse.from(await this.connection.get());
  }

  /** The key is write-only: leave it out to keep the stored one. */
  @Put()
  async save(
    @Body() dto: SaveSisConnectionDto,
  ): Promise<SisConnectionResponse> {
    return SisConnectionResponse.from(await this.connection.save(dto));
  }

  /** Asks the SIS for its terms with the stored key. */
  @Post('test')
  @HttpCode(HttpStatus.OK)
  async test(): Promise<SisTestResponse> {
    const result = await this.connection.test();
    return {
      error: result.error,
      message: result.message,
      active: result.active ?? null,
      terms: (result.terms ?? []).map((term) => ({
        ...term,
        termId: null,
        termName: null,
      })),
    };
  }

  /** Terms of the SIS with the PRUVISION term each is linked to. */
  @Get('terms')
  async terms(): Promise<SisTermsResponse> {
    return SisTermsResponse.from(await this.connection.terms());
  }

  /** Replaces the linked terms; only linked terms are synchronised. */
  @Put('terms')
  async setTerms(@Body() dto: SetSisTermLinksDto): Promise<SisTermsResponse> {
    return SisTermsResponse.fromLinks(
      await this.connection.setTermLinks(dto.links),
    );
  }

  /** Starts a run; `409 SYNC_RUNNING` while one is active. */
  @Post('sync')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(): Promise<SisRunResponse> {
    return SisRunResponse.from(await this.sync.start());
  }

  /** Applies a run that stopped as `NEEDS_CONFIRMATION` (mass-removal guard). */
  @Post('runs/:id/confirm')
  @HttpCode(HttpStatus.ACCEPTED)
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SisRunResponse> {
    return SisRunResponse.from(await this.sync.confirm(id));
  }

  @Get('runs')
  async runs(): Promise<SisRunResponse[]> {
    return (await this.sync.list()).map(SisRunResponse.from);
  }

  @Get('runs/:id')
  async run(@Param('id', ParseUUIDPipe) id: string): Promise<SisRunResponse> {
    return SisRunResponse.from(await this.sync.get(id));
  }

  @Get('sections')
  async listSections(
    @Query() query: ListSisSectionsQuery,
  ): Promise<SisSectionResponse[]> {
    return (await this.sections.list(query.termId)).map(
      SisSectionResponse.from,
    );
  }

  /** Sections taught together become the course of the first key; `409 COURSE_HAS_SESSIONS`. */
  @Post('sections/merge')
  @HttpCode(HttpStatus.OK)
  async merge(@Body() dto: MergeSisSectionsDto): Promise<SisSectionResponse[]> {
    return (await this.sections.merge(dto.sectionKeys)).map(
      SisSectionResponse.from,
    );
  }

  /** Teaches the sections as an existing course, e.g. one made before the link. */
  @Post('sections/assign')
  @HttpCode(HttpStatus.OK)
  async assign(
    @Body() dto: AssignSisSectionsDto,
  ): Promise<SisSectionResponse[]> {
    return (await this.sections.assign(dto.sectionKeys, dto.courseId)).map(
      SisSectionResponse.from,
    );
  }

  @Get('pushes')
  async listPushes(
    @Query() query: ListSisPushesQuery,
  ): Promise<SisPushResponse[]> {
    return (await this.pushes.list(query.status)).map(SisPushResponse.from);
  }

  /** Sends the session's attendance again. */
  @Post('pushes/:sessionId/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  async retry(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<void> {
    await this.pushes.retry(sessionId);
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { ParseDateOnlyPipe } from '../../../shared/http/parse-date-only.pipe.js';
import {
  CreateCalendarExceptionDto,
  CreateTermDto,
  UpdateTermDto,
} from './dto/term.dto.js';
import {
  CalendarExceptionResponse,
  TermResponse,
} from './dto/term.response.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { TermsService } from './terms.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Terms')
@ApiBearerAuth()
@Controller('terms')
export class TermsController {
  constructor(
    private readonly terms: TermsService,
    private readonly sessions: SessionsService,
  ) {}

  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(): Promise<TermResponse[]> {
    return (await this.terms.list()).map(TermResponse.from);
  }

  @Get(':id')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<TermResponse> {
    return TermResponse.from(await this.terms.get(id));
  }

  @Post()
  @Roles(INSTITUTION_ADMIN)
  async create(@Body() dto: CreateTermDto): Promise<TermResponse> {
    return TermResponse.from(await this.terms.create(dto));
  }

  @Patch(':id')
  @Roles(INSTITUTION_ADMIN)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTermDto,
  ): Promise<TermResponse> {
    return TermResponse.from(await this.terms.update(id, dto));
  }

  @Get(':id/calendar-exceptions')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async listExceptions(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CalendarExceptionResponse[]> {
    return (await this.terms.listExceptions(id)).map(
      CalendarExceptionResponse.from,
    );
  }

  @Post(':id/calendar-exceptions')
  @Roles(INSTITUTION_ADMIN)
  async addException(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCalendarExceptionDto,
  ): Promise<CalendarExceptionResponse> {
    return CalendarExceptionResponse.from(
      await this.sessions.excludeDay(id, dto),
    );
  }

  @Delete(':id/calendar-exceptions/:date')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(INSTITUTION_ADMIN)
  async removeException(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('date', ParseDateOnlyPipe) date: string,
  ): Promise<void> {
    await this.sessions.restoreDay(id, date);
  }
}

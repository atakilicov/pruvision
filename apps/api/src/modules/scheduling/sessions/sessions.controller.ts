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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { IfMatchVersion } from '../../../shared/http/if-match.js';
import {
  CancelSessionDto,
  GenerateSessionsQuery,
  ListSessionsQuery,
  MyScheduleQuery,
  StartSessionDto,
  UpdateSessionDto,
} from './dto/session.dto.js';
import {
  GenerationResultResponse,
  SessionPlanResponse,
  SessionQrResponse,
  SessionResponse,
} from './dto/session.response.js';
import { SessionsService } from './sessions.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR, STUDENT } = InstitutionRole;
const IF_MATCH = {
  name: 'If-Match',
  required: false,
  description: 'Session `version`',
};

@ApiTags('Sessions')
@ApiBearerAuth()
@Controller()
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  /** UC-02: own sessions as instructor and/or student (max. 62 days). */
  @Get('me/schedule')
  @Roles(STUDENT, INSTRUCTOR)
  async mySchedule(
    @Query() query: MyScheduleQuery,
  ): Promise<SessionResponse[]> {
    const { as, ...range } = query;
    return (await this.sessions.mySchedule(range, as)).map(
      SessionResponse.from,
    );
  }

  /** Admins: all sessions; instructors: sessions of their courses (max. 62 days). */
  @Get('sessions')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(@Query() query: ListSessionsQuery): Promise<SessionResponse[]> {
    return (await this.sessions.list(query)).map(SessionResponse.from);
  }

  @Get('sessions/:id')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR, STUDENT)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<SessionResponse> {
    return SessionResponse.from(await this.sessions.get(id));
  }

  /**
   * UC-07: room, mode and additional evidence until the end (ROOM_CONFLICT).
   * During the lecture: move rooms, or switch to the Mobile Master when the
   * classroom device fails; the caller becomes the operator.
   */
  @Patch('sessions/:id')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSessionDto,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(await this.sessions.update(id, dto, version));
  }

  /** Copies the policy snapshot and plans the windows (UC-06, Fig. 10). */
  @Post('sessions/:id/start')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartSessionDto,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(
      await this.sessions.start(id, dto.masterType, version),
    );
  }

  @Post('sessions/:id/pause')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async pause(
    @Param('id', ParseUUIDPipe) id: string,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(await this.sessions.pause(id, version));
  }

  /** Remaining windows move by the length of the pause; `planVersion` changes. */
  @Post('sessions/:id/resume')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async resume(
    @Param('id', ParseUUIDPipe) id: string,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(await this.sessions.resume(id, version));
  }

  @Post('sessions/:id/end')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async end(
    @Param('id', ParseUUIDPipe) id: string,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(await this.sessions.end(id, version));
  }

  @Post('sessions/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  @ApiHeader(IF_MATCH)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSessionDto,
    @IfMatchVersion() version?: number,
  ): Promise<SessionResponse> {
    return SessionResponse.from(
      await this.sessions.cancel(id, dto.reason, version),
    );
  }

  /** Mobile Master only, from 15 minutes before the start. */
  @Get('sessions/:id/plan')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async plan(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SessionPlanResponse> {
    return SessionPlanResponse.from(await this.sessions.plan(id));
  }

  /** Current window's QR code for the instructor's screen, if additional evidence is enabled (UC-04). */
  @Get('sessions/:id/qr')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async qr(@Param('id', ParseUUIDPipe) id: string): Promise<SessionQrResponse> {
    return this.sessions.qr(id);
  }

  /** Creates the term's sessions from the timetable; running it again creates only missing ones. */
  @Post('terms/:termId/session-generation')
  @HttpCode(HttpStatus.OK)
  @Roles(INSTITUTION_ADMIN)
  async generate(
    @Param('termId', ParseUUIDPipe) termId: string,
    @Query() query: GenerateSessionsQuery,
  ): Promise<GenerationResultResponse> {
    return GenerationResultResponse.from(
      await this.sessions.generate(termId, query.dryRun ?? false),
    );
  }
}

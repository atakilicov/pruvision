import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { IfMatchVersion } from '../../shared/http/if-match.js';
import { mapPage } from '../../shared/pagination/cursor-page.js';
import { SessionRecordsQuery } from './records/dto/record.dto.js';
import {
  RecordDetailResponse,
  RecordPageResponse,
  RecordResponse,
  SessionLiveResponse,
} from './records/dto/record.response.js';
import { RecordsService } from './records/records.service.js';
import {
  BulkReviewDto,
  BulkReviewResponse,
  MarkDto,
  ReviewDto,
  ReviewQueueQuery,
} from './reviews/dto/review.dto.js';
import { ReviewsService } from './reviews/reviews.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

/** Instructor and admin views of attendance (UC-06, UC-09). */
@ApiTags('Attendance')
@ApiBearerAuth()
@Roles(INSTITUTION_ADMIN, INSTRUCTOR)
@Controller()
export class AttendanceController {
  constructor(
    private readonly records: RecordsService,
    private readonly reviews: ReviewsService,
  ) {}

  @Get('sessions/:id/records')
  async sessionRecords(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: SessionRecordsQuery,
  ): Promise<RecordResponse[]> {
    return (await this.records.sessionRecords(id, query.status)).map(
      RecordResponse.from,
    );
  }

  /** Poll every few seconds while broadcasting (I03). */
  @Get('sessions/:id/live')
  async live(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SessionLiveResponse> {
    return SessionLiveResponse.from(await this.records.live(id));
  }

  @Get('records/:id')
  async record(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecordDetailResponse> {
    return RecordDetailResponse.fromDetail(await this.records.recordDetail(id));
  }

  /** REVIEW_REQUIRED records of the courses the caller manages (I05). */
  @Get('review-queue')
  async queue(@Query() query: ReviewQueueQuery): Promise<RecordPageResponse> {
    const page = await this.reviews.queue(query);
    return mapPage(
      { ...page, items: await this.records.views(page.items) },
      RecordResponse.from,
    );
  }

  /** Approve or reject with a reason (I06). A record that changed meanwhile → 409/412. */
  @Post('records/:id/reviews')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'If-Match',
    required: false,
    description: 'Record `version`',
  })
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewDto,
    @IfMatchVersion() version?: number,
  ): Promise<RecordDetailResponse> {
    await this.reviews.decide(id, dto.decision, dto.reason, version);
    return RecordDetailResponse.fromDetail(await this.records.recordDetail(id));
  }

  /**
   * I09: mark a student present or absent by hand at any time after the
   * start, whatever the evidence says. Audited like a review; late evidence
   * does not change it afterwards.
   */
  @Post('records/:id/marks')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'If-Match',
    required: false,
    description: 'Record `version`',
  })
  async mark(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkDto,
    @IfMatchVersion() version?: number,
  ): Promise<RecordDetailResponse> {
    await this.reviews.mark(
      id,
      dto.present ? 'APPROVED' : 'REJECTED',
      dto.reason,
      version,
    );
    return RecordDetailResponse.fromDetail(await this.records.recordDetail(id));
  }

  /** UC-09 3b. */
  @Post('reviews/bulk')
  @HttpCode(HttpStatus.OK)
  async bulk(@Body() dto: BulkReviewDto): Promise<BulkReviewResponse> {
    return {
      results: await this.reviews.decideMany(
        dto.recordIds,
        dto.decision,
        dto.reason,
      ),
    };
  }
}

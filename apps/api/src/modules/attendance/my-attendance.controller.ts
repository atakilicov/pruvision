import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { mapPage } from '../../shared/pagination/cursor-page.js';
import { MyAttendanceQuery, MyRecordsQuery } from './records/dto/record.dto.js';
import {
  CourseAttendanceResponse,
  RecordDetailResponse,
  RecordPageResponse,
  RecordResponse,
} from './records/dto/record.response.js';
import { RecordsService } from './records/records.service.js';

/** A student's own attendance (UC-05; S05, S06). */
@ApiTags('My attendance')
@ApiBearerAuth()
@Roles(InstitutionRole.STUDENT)
@Controller('me/attendance')
export class MyAttendanceController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  async courses(
    @Query() query: MyAttendanceQuery,
  ): Promise<CourseAttendanceResponse[]> {
    return (await this.records.myCourses(query.termId)).map(
      CourseAttendanceResponse.from,
    );
  }

  @Get('records')
  async list(@Query() query: MyRecordsQuery): Promise<RecordPageResponse> {
    return mapPage(await this.records.myRecords(query), RecordResponse.from);
  }

  /** Window-by-window evidence and any instructor decision with its reason. */
  @Get('records/:id')
  async record(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecordDetailResponse> {
    return RecordDetailResponse.fromDetail(await this.records.myRecord(id));
  }
}

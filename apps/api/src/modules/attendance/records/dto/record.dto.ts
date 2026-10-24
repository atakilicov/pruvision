import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';

export const ATTENDANCE_STATUSES = [
  'PENDING',
  'VERIFIED',
  'REVIEW_REQUIRED',
  'MANUALLY_APPROVED',
  'REJECTED',
] as const;

export class SessionRecordsQuery {
  @ApiPropertyOptional({ enum: ATTENDANCE_STATUSES })
  @IsOptional()
  @IsIn(ATTENDANCE_STATUSES)
  status?: (typeof ATTENDANCE_STATUSES)[number];
}

export class MyRecordsQuery extends CursorPageQuery {
  @IsOptional()
  @IsUUID()
  courseId?: string;
}

export class MyAttendanceQuery {
  @IsOptional()
  @IsUUID()
  termId?: string;
}

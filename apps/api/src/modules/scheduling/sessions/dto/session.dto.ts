import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { ToBoolean } from '../../../../shared/http/to-boolean.js';

const SESSION_STATES = [
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'ENDED',
  'CANCELLED',
] as const;
const MASTER_TYPES = ['PHYSICAL', 'MOBILE'] as const;

/** A time range of at most 62 days. */
export class SessionRangeQuery {
  /** ISO date-time, inclusive. */
  @Type(() => Date)
  @IsDate()
  from: Date;

  /** ISO date-time, exclusive. */
  @Type(() => Date)
  @IsDate()
  to: Date;
}

export class MyScheduleQuery extends SessionRangeQuery {
  /**
   * One side only, for a person who both teaches and studies here: the
   * lectures they attend (`STUDENT`) or the ones they teach (`INSTRUCTOR`).
   */
  @ApiPropertyOptional({ enum: ['STUDENT', 'INSTRUCTOR'] })
  @IsOptional()
  @IsIn(['STUDENT', 'INSTRUCTOR'])
  as?: 'STUDENT' | 'INSTRUCTOR';
}

export class ListSessionsQuery extends SessionRangeQuery {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ enum: SESSION_STATES })
  @IsOptional()
  @IsIn(SESSION_STATES)
  state?: (typeof SESSION_STATES)[number];
}

export class StartSessionDto {
  /** Overrides the planned mode, e.g. Mobile Master in a room without a device. */
  @ApiPropertyOptional({ enum: MASTER_TYPES })
  @IsOptional()
  @IsIn(MASTER_TYPES)
  masterType?: (typeof MASTER_TYPES)[number];
}

export class CancelSessionDto {
  @IsString()
  @Length(1, 200)
  reason: string;
}

/**
 * UC-07: room, mode and additional evidence until the session ends. While it
 * runs, a new room or mode takes over the remaining windows (lecture moved,
 * classroom device failed).
 */
export class UpdateSessionDto {
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional({ enum: MASTER_TYPES })
  @IsOptional()
  @IsIn(MASTER_TYPES)
  masterType?: (typeof MASTER_TYPES)[number];

  @IsOptional()
  @IsBoolean()
  additionalEvidenceEnabled?: boolean;
}

export class GenerateSessionsQuery {
  /** Only report what would be created. */
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  dryRun?: boolean;
}

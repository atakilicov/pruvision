import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { TIME_OF_DAY_PATTERN } from '../../../../shared/time/time-of-day.js';

export class CreateTimetableSlotDto {
  /** ISO day of week, 1 = Monday … 7 = Sunday. */
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek: number;

  /** HH:mm in the institution's time zone. */
  @Matches(TIME_OF_DAY_PATTERN)
  startTime: string;

  /** HH:mm, after startTime. */
  @Matches(TIME_OF_DAY_PATTERN)
  endTime: string;

  @IsUUID()
  roomId: string;

  /** Must be an instructor assigned to the course. */
  @IsUUID()
  instructorUserId: string;

  @ApiProperty({ enum: ['PHYSICAL', 'MOBILE'] })
  @IsIn(['PHYSICAL', 'MOBILE'])
  masterType: 'PHYSICAL' | 'MOBILE';
}

export class UpdateTimetableSlotDto extends PartialType(
  CreateTimetableSlotDto,
) {}

export class RoomTimetableQuery {
  @IsOptional()
  @IsUUID()
  termId?: string;
}

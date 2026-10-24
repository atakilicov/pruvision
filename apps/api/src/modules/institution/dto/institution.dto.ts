import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ enum: ['TR', 'EN'] })
  @IsOptional()
  @IsIn(['TR', 'EN'])
  defaultLocale?: 'TR' | 'EN';

  /** IANA time zone of timetable times, e.g. Europe/Istanbul. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;

  /** Raw evidence is deleted after this many days (UC-17). */
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(3650)
  evidenceRetentionDays?: number;

  /** Attendance records are deleted after this many days, never before their evidence. */
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(3650)
  recordRetentionDays?: number;

  /** A Physical Master silent for longer raises an alert (UC-15 2a). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  deviceOfflineAlertMinutes?: number;
}

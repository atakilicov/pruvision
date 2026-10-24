import { Type } from 'class-transformer';
import {
  IsDate,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CourseReportQuery {
  /** Sessions starting at or after this instant. */
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  /** Sessions starting before this instant. */
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class InstitutionReportQuery {
  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;
}

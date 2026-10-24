import { PartialType } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { DATE_ONLY_PATTERN } from '../../../../shared/time/date-only.js';

export class CreateTermDto {
  /** Unique within the institution, e.g. "2026-27 Fall". */
  @IsString()
  @Length(1, 64)
  name: string;

  /** YYYY-MM-DD */
  @Matches(DATE_ONLY_PATTERN)
  startsOn: string;

  /** YYYY-MM-DD, after startsOn. */
  @Matches(DATE_ONLY_PATTERN)
  endsOn: string;
}

export class UpdateTermDto extends PartialType(CreateTermDto) {}

export class CreateCalendarExceptionDto {
  /** A day without classes inside the term (e.g. a public holiday), YYYY-MM-DD. */
  @Matches(DATE_ONLY_PATTERN)
  date: string;

  @IsString()
  @Length(1, 128)
  reason: string;
}

import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';

export class CreateCourseDto {
  @IsUUID()
  termId: string;

  /** Unique within the term, e.g. "COMP4902". */
  @IsString()
  @Length(1, 32)
  code: string;

  @IsString()
  @Length(1, 200)
  title: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  department?: string;

  /** Assigned at once; each must be an active INSTRUCTOR member. */
  @ApiProperty({ type: [String], format: 'uuid', required: false })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  instructorUserIds?: string[];
}

/** A course cannot move to another term; instructors change with PUT /instructors. */
export class UpdateCourseDto extends PartialType(
  OmitType(CreateCourseDto, ['termId', 'instructorUserIds']),
) {}

export class SetInstructorsDto {
  /** Replaces the assigned instructors; each must be an active INSTRUCTOR member. */
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  userIds: string[];
}

export class ListCoursesQuery extends CursorPageQuery {
  @IsOptional()
  @IsUUID()
  termId?: string;

  /** Searches code and title. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

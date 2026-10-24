import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';

export class EnrollStudentsDto {
  /** Each must be an active STUDENT member. Withdrawn students are re-enrolled. */
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  studentUserIds: string[];
}

export class ListEnrollmentsQuery extends CursorPageQuery {
  @ApiPropertyOptional({ enum: ['ENROLLED', 'WITHDRAWN'] })
  @IsOptional()
  @IsIn(['ENROLLED', 'WITHDRAWN'])
  status?: 'ENROLLED' | 'WITHDRAWN';
}

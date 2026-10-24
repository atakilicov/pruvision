import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';

export class ReviewDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  /** Mandatory (FR-11), e.g. "Present, phone battery empty – confirmed in class". */
  @IsString()
  @Length(3, 500)
  reason: string;
}

export class BulkReviewDto extends ReviewDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  recordIds: string[];
}

export class ReviewQueueQuery extends CursorPageQuery {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  sessionId?: string;
}

export class BulkReviewResultResponse {
  recordId: string;
  outcome: 'DECIDED' | 'NOT_REVIEWABLE' | 'NOT_FOUND' | 'FORBIDDEN';
}

export class BulkReviewResponse {
  results: BulkReviewResultResponse[];
}

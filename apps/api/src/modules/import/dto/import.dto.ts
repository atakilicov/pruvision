import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumberString,
  IsObject,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

const ENTITY_TYPES = ['USERS', 'COURSES', 'ROOMS', 'ENROLLMENTS'] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

export class UploadImportDto {
  @ApiProperty({ enum: ENTITY_TYPES })
  @IsIn(ENTITY_TYPES)
  entityType: EntityType;
}

export class ImportMappingDto {
  /** Every source column → PRUVISION field, or null to ignore the column. */
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', nullable: true },
    example: { 'E-posta': 'email', 'Ad Soyad': 'fullName', Not: null },
  })
  @IsObject()
  mapping: Record<string, string | null>;
}

export class ImportRowsQuery {
  @ApiPropertyOptional({ enum: ['VALID', 'INVALID', 'COMMITTED', 'SKIPPED'] })
  @IsOptional()
  @IsIn(['VALID', 'INVALID', 'COMMITTED', 'SKIPPED'])
  status?: 'VALID' | 'INVALID' | 'COMMITTED' | 'SKIPPED';

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  /** Row number of the last row of the previous page. */
  @IsOptional()
  @IsNumberString()
  cursor?: string;
}

export class IntegrationImportDto {
  @ApiProperty({ enum: ENTITY_TYPES })
  @IsIn(ENTITY_TYPES)
  entityType: EntityType;

  /** Rows with PRUVISION field names, e.g. `{ "email": "…", "fullName": "…", "roles": ["STUDENT"] }`. */
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsObject({ each: true })
  rows: Record<string, unknown>[];

  /** Commit as soon as validation is done (valid rows only). */
  @IsOptional()
  @IsBoolean()
  autoCommit: boolean = false;
}

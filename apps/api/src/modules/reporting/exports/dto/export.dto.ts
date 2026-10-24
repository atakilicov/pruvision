import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ExportFiltersDto {
  /** Required for COURSE exports. */
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class CreateExportDto {
  @ApiProperty({ enum: ['COURSE', 'INSTITUTION'] })
  @IsIn(['COURSE', 'INSTITUTION'])
  scope: 'COURSE' | 'INSTITUTION';

  @ApiProperty({ enum: ['CSV', 'PDF'] })
  @IsIn(['CSV', 'PDF'])
  format: 'CSV' | 'PDF';

  @ValidateNested()
  @Type(() => ExportFiltersDto)
  filters: ExportFiltersDto = {};
}

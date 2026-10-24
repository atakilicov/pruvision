import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export class UpdateMeDto {
  @IsOptional()
  @IsString()
  @Length(1, 128)
  fullName?: string;

  @ApiPropertyOptional({ enum: ['TR', 'EN'] })
  @IsOptional()
  @IsIn(['TR', 'EN'])
  locale?: 'TR' | 'EN';
}

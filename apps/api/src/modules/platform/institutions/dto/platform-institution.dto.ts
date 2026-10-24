import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class InstitutionAdminDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 200)
  fullName: string;
}

export class CreateInstitutionDto {
  @IsString()
  @Length(2, 200)
  name: string;

  /** Short name; derived from the name when left out. */
  @IsOptional()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  @MaxLength(48)
  slug?: string;

  @ApiPropertyOptional({ enum: ['TR', 'EN'] })
  @IsOptional()
  @IsIn(['TR', 'EN'])
  defaultLocale?: 'TR' | 'EN';

  /** IANA time zone; Europe/Istanbul when left out. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;

  @ValidateNested()
  @Type(() => InstitutionAdminDto)
  firstAdmin: InstitutionAdminDto;
}

export class RenameInstitutionDto {
  @IsString()
  @Length(2, 200)
  name: string;
}

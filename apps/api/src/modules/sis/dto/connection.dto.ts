import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class SaveSisConnectionDto {
  /** Address of the SIS, e.g. https://edumetrics.example.edu.tr */
  @IsString()
  @Length(1, 300)
  baseUrl: string;

  /** The `emk_…` key printed by the SIS. Leave out to keep the stored one; required when the address changes. */
  @IsOptional()
  @IsString()
  @Length(1, 220)
  apiKey?: string;

  /** e.g. `{studentNo}@ogr.example.edu.tr` */
  @IsString()
  @Length(1, 200)
  studentEmailTemplate: string;

  /** Hour of the daily run in the institution's time zone. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  syncHourLocal?: number;

  /** Turns the daily run and the attendance push on. */
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** Send the invitation e-mail to people a run creates. */
  @IsOptional()
  @IsBoolean()
  inviteNewMembers?: boolean;
}

export class SisTermLinkDto {
  @IsInt()
  @Min(1900)
  @Max(2200)
  year: number;

  @IsString()
  @Length(1, 40)
  semester: string;

  @IsUUID()
  termId: string;
}

export class SetSisTermLinksDto {
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => SisTermLinkDto)
  links: SisTermLinkDto[];
}

export class MergeSisSectionsDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 120, { each: true })
  sectionKeys: string[];
}

export class AssignSisSectionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 120, { each: true })
  sectionKeys: string[];

  @IsUUID()
  courseId: string;
}

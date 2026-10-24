import { Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import type { PlatformSettings } from '../platform-settings.js';

/** Send null to clear a text setting. */
export class UpdatePlatformSettingsDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsEmail()
  supportEmail?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  maintenanceNotice?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d+\.\d+\.\d+$/)
  minMobileAppVersion?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  firmwareLinkMinutes?: number;
}

export class PlatformSettingsResponse implements PlatformSettings {
  supportEmail: string | null;
  maintenanceNotice: string | null;
  minMobileAppVersion: string | null;
  firmwareLinkMinutes: number;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MobilePlatform } from '../../domain/device-binding.js';

const PLATFORMS = Object.values(MobilePlatform);

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 128)
  password: string;

  /** Mobile app only: stable ID of this app installation. */
  @IsOptional()
  @IsString()
  @Length(8, 128)
  installationId?: string;

  /** Required together with installationId. */
  @ApiPropertyOptional({ enum: PLATFORMS })
  @ValidateIf((dto: LoginDto) => dto.installationId !== undefined)
  @IsIn(PLATFORMS)
  platform?: MobilePlatform;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  deviceModel?: string;

  /** After DEVICE_BINDING_CONFLICT: move the student's phone binding to this installation (NFR-S2). */
  @IsOptional()
  @IsBoolean()
  rebindDevice?: boolean;
}

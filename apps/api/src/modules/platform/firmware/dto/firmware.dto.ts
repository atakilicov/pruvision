import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBase64,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { FIRMWARE_VERSION } from '../../domain/platform-rules.js';

/** Multipart fields next to the `image` file. */
export class UploadFirmwareDto {
  /** e.g. 1.2.0 or 1.2.1-rc1 */
  @Matches(FIRMWARE_VERSION)
  @MaxLength(40)
  version: string;

  /** Hex SHA-256 of the image. */
  @Matches(/^[0-9a-fA-F]{64}$/)
  sha256: string;

  /** Base64 signature over the image (checked by the device). */
  @IsBase64()
  @MaxLength(512)
  signature: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class StartRolloutDto {
  @IsUUID()
  releaseId: string;

  /** The pilot group. */
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  deviceIds: string[];
}

export class FirmwareImageQuery {
  @IsString()
  @MaxLength(2000)
  token: string;
}

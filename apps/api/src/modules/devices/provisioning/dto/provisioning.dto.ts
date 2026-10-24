import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

const SERIAL = /^[A-Z0-9][A-Z0-9-]{3,39}$/;

export class EnrolDeviceDto {
  /** As printed on the device, e.g. "PM-ESP32C3-0001". */
  @Matches(SERIAL)
  serialNumber: string;

  /** The code on the display, 8 base32 characters; dashes and spaces are ignored. */
  @IsString()
  @Length(8, 12)
  pairingCode: string;

  /** PKCS#10 request for an EC P-256 key generated on the device (PEM). */
  @IsString()
  @Length(100, 4096)
  csrPem: string;

  @IsString()
  @Length(1, 32)
  firmwareVersion: string;

  @IsOptional()
  @IsString()
  @Length(1, 32)
  hwRevision?: string;
}

export class PollEnrolmentDto {
  @IsString()
  @Length(8, 12)
  pairingCode: string;
}

export class ClaimDeviceDto {
  @Matches(SERIAL)
  serialNumber: string;

  @IsString()
  @Length(8, 12)
  pairingCode: string;

  @IsUUID()
  roomId: string;
}

import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class FleetDevicesQuery {
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  firmwareVersion?: string;
}

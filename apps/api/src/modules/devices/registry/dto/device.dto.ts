import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { MASTER_STATES } from '../../domain/device.js';

export class ListDevicesQuery {
  @ApiPropertyOptional({ enum: MASTER_STATES })
  @IsOptional()
  @IsIn(MASTER_STATES)
  state?: (typeof MASTER_STATES)[number];

  @IsOptional()
  @IsUUID()
  roomId?: string;
}

export class UpdateDeviceConfigDto {
  /** BLE transmit power of the ESP32-C3. */
  @IsOptional()
  @IsInt()
  @Min(-24)
  @Max(20)
  txPowerDbm?: number;

  /** BLE advertising interval. */
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10_240)
  advIntervalMs?: number;

  @ApiPropertyOptional({ enum: ['STANDARD', 'MINIMAL'] })
  @IsOptional()
  @IsIn(['STANDARD', 'MINIMAL'])
  displayMode?: 'STANDARD' | 'MINIMAL';

  @ApiPropertyOptional({ enum: ['TR', 'EN'] })
  @IsOptional()
  @IsIn(['TR', 'EN'])
  locale?: 'TR' | 'EN';
}

export class MoveDeviceDto {
  @IsUUID()
  roomId: string;
}

export class ListAlertsQuery {
  @ApiPropertyOptional({ enum: ['OPEN', 'ACKNOWLEDGED', 'CLOSED'] })
  @IsOptional()
  @IsIn(['OPEN', 'ACKNOWLEDGED', 'CLOSED'])
  status?: 'OPEN' | 'ACKNOWLEDGED' | 'CLOSED';
}

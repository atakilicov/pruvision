import { ApiProperty } from '@nestjs/swagger';

export class FleetDeviceResponse {
  id: string;
  institutionId: string;
  institutionName: string;
  serialNumber: string;
  state: string;
  firmwareVersion: string | null;
  hwRevision: string | null;
  lastSeenAt: Date | null;
  online: boolean;
}

export class FleetGroupResponse {
  total: number;
  online: number;
  /** Device count per Fig. 12 state. */
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  byState: Record<string, number>;
  /** Device count per firmware version ("unknown" before the first status). */
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  byFirmware: Record<string, number>;
}

export class FleetInstitutionResponse extends FleetGroupResponse {
  institutionId: string;
  institutionName: string;
}

export class FleetOverviewResponse {
  totals: FleetGroupResponse;
  institutions: FleetInstitutionResponse[];
}

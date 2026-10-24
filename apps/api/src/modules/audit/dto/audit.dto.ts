import { Type } from 'class-transformer';
import {
  IsDate,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CursorPageQuery } from '../../../shared/pagination/cursor-page.query.js';

export class AuditQuery extends CursorPageQuery {
  /** e.g. ROLES_CHANGED, ATTENDANCE_REVIEWED, DEVICE_REGISTERED */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  action?: string;

  /** e.g. UserAccount, AttendanceRecord, PhysicalMaster */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityType?: string;

  @IsOptional()
  @IsUUID()
  entityId?: string;

  @IsOptional()
  @IsUUID()
  actorId?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { InstitutionRole } from '../../../../shared/auth/roles.js';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';
import { MembershipStatus } from '../../domain/membership.js';
import { INSTITUTION_ROLES } from './roles.dto.js';

const STATUSES = Object.values(MembershipStatus);

export class ListUsersQuery extends CursorPageQuery {
  @ApiPropertyOptional({ enum: INSTITUTION_ROLES })
  @IsOptional()
  @IsIn(INSTITUTION_ROLES)
  role?: InstitutionRole;

  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: MembershipStatus;

  /** Searches name, e-mail and member number. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  q?: string;
}

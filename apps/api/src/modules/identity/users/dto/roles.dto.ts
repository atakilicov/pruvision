import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn } from 'class-validator';
import { InstitutionRole } from '../../../../shared/auth/roles.js';

export const INSTITUTION_ROLES = Object.values(InstitutionRole);

export class SetRolesDto {
  @ApiProperty({ enum: INSTITUTION_ROLES, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(INSTITUTION_ROLES, { each: true })
  roles: InstitutionRole[];
}

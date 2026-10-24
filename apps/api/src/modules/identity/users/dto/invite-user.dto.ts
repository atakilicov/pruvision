import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { SetRolesDto } from './roles.dto.js';

export class InviteUserDto extends SetRolesDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 128)
  fullName: string;

  /** Institution-specific number, e.g. the student number used by imports. */
  @IsOptional()
  @IsString()
  @Length(1, 32)
  memberNumber?: string;
}

import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsString, Length, MaxLength } from 'class-validator';

export class AppointStaffDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 200)
  fullName: string;

  @ApiProperty({ enum: ['SYSTEM_ADMIN', 'SUPERADMIN'] })
  @IsIn(['SYSTEM_ADMIN', 'SUPERADMIN'])
  role: 'SYSTEM_ADMIN' | 'SUPERADMIN';
}

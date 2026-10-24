import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  @IsString()
  @Length(20, 200)
  refreshToken: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @Length(20, 200)
  token: string;

  @IsString()
  @Length(1, 128)
  newPassword: string;
}

export class AcceptInvitationDto {
  /** Sets the password of a new account; ignored when the account already has one. */
  @IsString()
  @Length(1, 128)
  password: string;
}

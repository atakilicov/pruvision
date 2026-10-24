import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/auth/decorators.js';
import { AuthRateLimit } from '../../../shared/http/rate-limit.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AuthService } from './auth.service.js';
import { LoginResponse, TokenPairResponse } from './dto/auth.response.js';
import { SelectContextDto, SwitchContextDto } from './dto/context.dto.js';
import { LoginDto } from './dto/login.dto.js';
import {
  AcceptInvitationDto,
  ForgotPasswordDto,
  RefreshTokenDto,
  ResetPasswordDto,
} from './dto/token.dto.js';
import { PasswordResetService } from './password-reset.service.js';

@ApiTags('Auth')
@Public()
@AuthRateLimit()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly invitations: InvitationsService,
  ) {}

  /** UC-01. Mobile clients send installationId and platform. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto): Promise<LoginResponse> {
    const result = await this.auth.login({
      email: dto.email,
      password: dto.password,
      client: {
        installationId: dto.installationId ?? null,
        platform: dto.platform ?? null,
        deviceModel: dto.deviceModel ?? null,
      },
      rebindDevice: dto.rebindDevice ?? false,
    });
    return LoginResponse.from(result);
  }

  @Post('select-context')
  @HttpCode(HttpStatus.OK)
  async selectContext(
    @Body() dto: SelectContextDto,
  ): Promise<TokenPairResponse> {
    return TokenPairResponse.from(
      await this.auth.selectContext(dto.selectionToken, dto.toChoice()),
    );
  }

  /** Changes institution (or to the platform) without signing in again. */
  @Post('switch-context')
  @HttpCode(HttpStatus.OK)
  async switchContext(
    @Body() dto: SwitchContextDto,
  ): Promise<TokenPairResponse> {
    return TokenPairResponse.from(
      await this.auth.switchContext(dto.refreshToken, dto.toChoice()),
    );
  }

  /** Rotates the refresh token; presenting a used token ends the whole session family. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto): Promise<TokenPairResponse> {
    return TokenPairResponse.from(await this.auth.refresh(dto.refreshToken));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: RefreshTokenDto): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<void> {
    await this.passwordReset.requestReset(dto.email);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.passwordReset.reset(dto.token, dto.newPassword);
  }

  @Post('invitations/:token/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  async acceptInvitation(
    @Param('token') token: string,
    @Body() dto: AcceptInvitationDto,
  ): Promise<void> {
    await this.invitations.accept(token, dto.password);
  }
}

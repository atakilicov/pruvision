import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Environment } from '../../../config/environment.js';
import type { RefreshToken } from '../../../generated/prisma/client.js';
import type { AccessTokenClaims } from '../../../shared/auth/auth-user.js';
import {
  generateSecureToken,
  hashSecureToken,
} from '../../../shared/crypto/secure-token.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Clock } from '../../../shared/time/clock.js';
import type { MobilePlatform } from '../domain/device-binding.js';
import type { LoginContext } from '../domain/login-context.js';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository.js';

const SELECTION_TOKEN_TTL_SECONDS = 300;

/** The app instance that signs in; empty for the web panel. */
export interface ClientInfo {
  installationId: string | null;
  platform: MobilePlatform | null;
  deviceModel: string | null;
}

export interface SessionGrant {
  userId: string;
  context: LoginContext;
  deviceBindingId: string | null;
  client: ClientInfo;
  /** Continue an existing refresh token family (rotation). */
  familyId?: string;
}

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

interface SelectionClaims {
  typ: 'selection';
  sub: string;
  ins?: string;
  plt?: MobilePlatform;
  mdl?: string;
  rb?: boolean;
}

export interface SelectionGrant {
  userId: string;
  client: ClientInfo;
  rebindDevice: boolean;
}

/** Signs access and selection JWTs and stores rotating refresh tokens (api-design §5.1). */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Environment, true>,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly clock: Clock,
  ) {}

  async issue(
    grant: SessionGrant,
  ): Promise<{ tokens: TokenPair; refreshTokenId: string }> {
    const { context } = grant;
    const claims: AccessTokenClaims = {
      typ: 'access',
      sub: grant.userId,
      ...(context.scope === 'INSTITUTION'
        ? {
            tid: context.institutionId,
            mid: context.membershipId,
            roles: context.roles,
          }
        : { prole: context.platformRoles }),
      ...(grant.deviceBindingId && { did: grant.deviceBindingId }),
    };
    const refreshToken = generateSecureToken();
    const refreshTokenExpiresAt = this.refreshExpiry(grant.client);
    const stored = await this.refreshTokens.create({
      userId: grant.userId,
      familyId: grant.familyId ?? randomUUID(),
      tokenHash: hashSecureToken(refreshToken),
      institutionId:
        context.scope === 'INSTITUTION' ? context.institutionId : null,
      membershipId:
        context.scope === 'INSTITUTION' ? context.membershipId : null,
      deviceBindingId: grant.deviceBindingId,
      installationId: grant.client.installationId,
      platform: grant.client.platform,
      expiresAt: refreshTokenExpiresAt,
    });
    return {
      tokens: {
        accessToken: await this.jwt.signAsync({ ...claims }),
        accessTokenExpiresIn: this.config.get('JWT_ACCESS_TTL_SECONDS', {
          infer: true,
        }),
        refreshToken,
        refreshTokenExpiresAt,
      },
      refreshTokenId: stored.id,
    };
  }

  findRefreshToken(token: string): Promise<RefreshToken | null> {
    return this.refreshTokens.findByHash(hashSecureToken(token));
  }

  signSelectionToken(grant: SelectionGrant): Promise<string> {
    const claims: SelectionClaims = {
      typ: 'selection',
      sub: grant.userId,
      ...(grant.client.installationId && { ins: grant.client.installationId }),
      ...(grant.client.platform && { plt: grant.client.platform }),
      ...(grant.client.deviceModel && { mdl: grant.client.deviceModel }),
      ...(grant.rebindDevice && { rb: true }),
    };
    return this.jwt.signAsync(
      { ...claims },
      { expiresIn: SELECTION_TOKEN_TTL_SECONDS },
    );
  }

  async verifySelectionToken(token: string): Promise<SelectionGrant> {
    const claims = await this.jwt
      .verifyAsync<SelectionClaims>(token)
      .catch(() => null);
    if (claims?.typ !== 'selection') {
      throw DomainError.unauthenticated(
        'INVALID_SELECTION_TOKEN',
        'The selection token is invalid or expired; sign in again',
      );
    }
    return {
      userId: claims.sub,
      client: {
        installationId: claims.ins ?? null,
        platform: claims.plt ?? null,
        deviceModel: claims.mdl ?? null,
      },
      rebindDevice: claims.rb ?? false,
    };
  }

  private refreshExpiry(client: ClientInfo): Date {
    const now = this.clock.now().getTime();
    const ttlMs = client.installationId
      ? this.config.get('REFRESH_TTL_MOBILE_DAYS', { infer: true }) * 86_400_000
      : this.config.get('REFRESH_TTL_WEB_HOURS', { infer: true }) * 3_600_000;
    return new Date(now + ttlMs);
  }
}

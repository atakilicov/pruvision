import { Injectable } from '@nestjs/common';
import type { RefreshToken } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Clock } from '../../../shared/time/clock.js';
import { normaliseEmail } from '../domain/email.js';
import {
  ContextChoice,
  findContext,
  LoginContext,
} from '../domain/login-context.js';
import {
  afterFailedLogin,
  isLocked,
  UNLOCKED,
} from '../domain/login-lockout.js';
import { PasswordHasher } from '../password-hasher.js';
import {
  AccountsRepository,
  AccountWithAccess,
} from '../repositories/accounts.repository.js';
import { DeviceBindingsRepository } from '../repositories/device-bindings.repository.js';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository.js';
import {
  ClientInfo,
  TokenPair,
  TokenService,
} from '../tokens/token.service.js';
import { AccessResolver } from './access-resolver.js';
import { SessionIssuer } from './session-issuer.js';

export interface LoginInput {
  email: string;
  password: string;
  client: ClientInfo;
  rebindDevice: boolean;
}

export type LoginResult =
  | { status: 'AUTHENTICATED'; tokens: TokenPair }
  | {
      status: 'CONTEXT_SELECTION_REQUIRED';
      selectionToken: string;
      contexts: LoginContext[];
    };

/** UC-01: sign-in, context selection and the refresh token lifecycle. */
@Injectable()
export class AuthService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly hasher: PasswordHasher,
    private readonly access: AccessResolver,
    private readonly sessions: SessionIssuer,
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly bindings: DeviceBindingsRepository,
    private readonly clock: Clock,
  ) {}

  async login(input: LoginInput): Promise<LoginResult> {
    const account = await this.accounts.findByEmail(
      normaliseEmail(input.email),
    );
    if (!account?.passwordHash) {
      await this.hasher.verifyAgainstDummy(input.password);
      throw invalidCredentials();
    }

    const now = this.clock.now();
    if (isLocked(account, now)) throw accountLocked(account.lockedUntil);
    if (!(await this.hasher.verify(account.passwordHash, input.password))) {
      const next = afterFailedLogin(account, now);
      await this.accounts.updateLockout(account.id, next);
      throw next.lockedUntil
        ? accountLocked(next.lockedUntil)
        : invalidCredentials();
    }
    if (account.failedLoginCount > 0) {
      await this.accounts.updateLockout(account.id, UNLOCKED);
    }
    assertNotDisabled(account);

    const contexts = await this.access.contextsOf(account);
    if (contexts.length === 0) {
      throw DomainError.forbidden(
        'MEMBERSHIP_INACTIVE',
        'You have no active membership; please contact your institution',
      );
    }
    if (contexts.length === 1) {
      const tokens = await this.sessions.open({
        userId: account.id,
        context: contexts[0],
        client: input.client,
        rebindDevice: input.rebindDevice,
      });
      return { status: 'AUTHENTICATED', tokens };
    }
    const selectionToken = await this.tokens.signSelectionToken({
      userId: account.id,
      client: input.client,
      rebindDevice: input.rebindDevice,
    });
    return { status: 'CONTEXT_SELECTION_REQUIRED', selectionToken, contexts };
  }

  async selectContext(
    selectionToken: string,
    choice: ContextChoice,
  ): Promise<TokenPair> {
    const grant = await this.tokens.verifySelectionToken(selectionToken);
    const account = await this.usableAccount(grant.userId);
    const context = await this.chosenContext(account, choice);
    return this.sessions.open({
      userId: account.id,
      context,
      client: grant.client,
      rebindDevice: grant.rebindDevice,
    });
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const current = await this.activeRefreshToken(refreshToken);
    const context = await this.continueOrRevoke(current, () =>
      this.continuation(current),
    );
    const tokens = await this.sessions.rotate(
      current,
      context,
      clientOf(current),
    );
    if (!tokens) {
      await this.revokeFamily(current);
      throw refreshTokenReused();
    }
    return tokens;
  }

  async switchContext(
    refreshToken: string,
    choice: ContextChoice,
  ): Promise<TokenPair> {
    const current = await this.activeRefreshToken(refreshToken);
    const account = await this.usableAccount(current.userId);
    const context = await this.chosenContext(account, choice);
    return this.sessions.switchTo(current, {
      userId: account.id,
      context,
      client: clientOf(current),
      rebindDevice: false,
    });
  }

  async logout(refreshToken: string): Promise<void> {
    const current = await this.tokens.findRefreshToken(refreshToken);
    if (current) await this.revokeFamily(current);
  }

  private async activeRefreshToken(token: string): Promise<RefreshToken> {
    const current = await this.tokens.findRefreshToken(token);
    if (!current) {
      throw DomainError.unauthenticated(
        'INVALID_REFRESH_TOKEN',
        'Unknown refresh token',
      );
    }
    if (current.revokedAt) {
      // A rotated or revoked token was presented again: assume it was stolen.
      await this.revokeFamily(current);
      throw refreshTokenReused();
    }
    if (current.expiresAt <= this.clock.now()) {
      throw DomainError.unauthenticated(
        'REFRESH_TOKEN_EXPIRED',
        'Please sign in again',
      );
    }
    return current;
  }

  /** Re-checks everything a refresh depends on; roles are read fresh from the database. */
  private async continuation(current: RefreshToken): Promise<LoginContext> {
    const account = await this.usableAccount(current.userId);
    const context = await this.chosenContext(
      account,
      current.institutionId
        ? { scope: 'INSTITUTION', institutionId: current.institutionId }
        : { scope: 'PLATFORM' },
    );
    if (current.deviceBindingId) {
      const binding = await this.bindings.findById(current.deviceBindingId);
      if (!binding || binding.revokedAt) {
        throw DomainError.unauthenticated(
          'DEVICE_BINDING_REVOKED',
          'This phone is no longer bound to your account; please sign in again',
        );
      }
    }
    return context;
  }

  /** Any failure while continuing a session ends the whole token family. */
  private async continueOrRevoke<T>(
    current: RefreshToken,
    next: () => Promise<T>,
  ): Promise<T> {
    try {
      return await next();
    } catch (error) {
      await this.revokeFamily(current);
      throw error;
    }
  }

  private async usableAccount(userId: string): Promise<AccountWithAccess> {
    const account = await this.accounts.findById(userId);
    if (!account) throw invalidCredentials();
    assertNotDisabled(account);
    return account;
  }

  private async chosenContext(
    account: AccountWithAccess,
    choice: ContextChoice,
  ): Promise<LoginContext> {
    const context = findContext(await this.access.contextsOf(account), choice);
    if (!context) {
      throw DomainError.forbidden(
        'CONTEXT_NOT_AVAILABLE',
        'You have no active access to the selected institution or scope',
      );
    }
    return context;
  }

  private revokeFamily(token: RefreshToken): Promise<void> {
    return this.refreshTokens.revokeWhere(
      { familyId: token.familyId },
      this.clock.now(),
    );
  }
}

function clientOf(token: RefreshToken): ClientInfo {
  return {
    installationId: token.installationId,
    platform: token.platform,
    deviceModel: null,
  };
}

function assertNotDisabled(account: AccountWithAccess): void {
  if (account.disabledAt) {
    throw DomainError.forbidden('ACCOUNT_DISABLED', 'This account is disabled');
  }
}

function invalidCredentials(): DomainError {
  return DomainError.unauthenticated(
    'INVALID_CREDENTIALS',
    'E-mail or password is incorrect',
  );
}

function accountLocked(until: Date | null): DomainError {
  return DomainError.unauthenticated(
    'ACCOUNT_LOCKED',
    'Too many failed attempts; the account is temporarily locked',
    { lockedUntil: until },
  );
}

function refreshTokenReused(): DomainError {
  return DomainError.unauthenticated(
    'REFRESH_TOKEN_REUSED',
    'This session was ended for security reasons; please sign in again',
  );
}

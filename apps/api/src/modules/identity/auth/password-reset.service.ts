import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment.js';
import {
  generateSecureToken,
  hashSecureToken,
} from '../../../shared/crypto/secure-token.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { normaliseEmail } from '../domain/email.js';
import { assertAcceptablePassword } from '../domain/password-policy.js';
import { passwordResetMail } from '../mail/identity-mails.js';
import { PasswordHasher } from '../password-hasher.js';
import { AccountsRepository } from '../repositories/accounts.repository.js';
import { OneTimeTokensRepository } from '../repositories/one-time-tokens.repository.js';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository.js';

const RESET_TTL_MINUTES = 30;

/** UC-01 1a: forgotten password. */
@Injectable()
export class PasswordResetService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly oneTimeTokens: OneTimeTokensRepository,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly hasher: PasswordHasher,
    private readonly mailer: Mailer,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  /** Always succeeds, so the response does not reveal whether the e-mail exists. */
  async requestReset(email: string): Promise<void> {
    const account = await this.accounts.findByEmail(normaliseEmail(email));
    if (!account || account.disabledAt) return;

    const token = generateSecureToken();
    await this.oneTimeTokens.createPasswordReset({
      userId: account.id,
      tokenHash: hashSecureToken(token),
      expiresAt: new Date(
        this.clock.now().getTime() + RESET_TTL_MINUTES * 60_000,
      ),
    });
    const webUrl = this.config.get('APP_WEB_URL', { infer: true });
    await this.mailer.send(
      passwordResetMail({
        to: account.email,
        fullName: account.fullName,
        locale: account.locale ?? 'TR',
        link: `${webUrl}/reset-password?token=${token}`,
        validMinutes: RESET_TTL_MINUTES,
      }),
    );
  }

  async reset(token: string, newPassword: string): Promise<void> {
    const reset = await this.oneTimeTokens.findUsablePasswordReset(
      hashSecureToken(token),
      this.clock.now(),
    );
    const account = reset && (await this.accounts.findById(reset.userId));
    if (!reset || !account) throw invalidResetToken();

    assertAcceptablePassword(newPassword, account.email);
    const passwordHash = await this.hasher.hash(newPassword);
    await this.applyReset(reset.id, account.id, passwordHash);
  }

  @Transactional()
  private async applyReset(
    resetId: string,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    const now = this.clock.now();
    if (!(await this.oneTimeTokens.markPasswordResetUsed(resetId, now))) {
      throw invalidResetToken();
    }
    await this.accounts.setPassword(userId, passwordHash);
    await this.refreshTokens.revokeWhere({ userId }, now);
    await this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId },
      action: 'PASSWORD_RESET',
      entityType: 'UserAccount',
      entityId: userId,
    });
  }
}

function invalidResetToken(): DomainError {
  return DomainError.invalid(
    'RESET_TOKEN_INVALID',
    'The password reset link is invalid or has expired',
  );
}

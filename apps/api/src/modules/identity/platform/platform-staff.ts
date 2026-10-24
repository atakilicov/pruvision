import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment.js';
import type { PlatformRole } from '../../../shared/auth/roles.js';
import {
  generateSecureToken,
  hashSecureToken,
} from '../../../shared/crypto/secure-token.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Mailer, type MailMessage } from '../../../shared/mail/mailer.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { normaliseEmail } from '../domain/email.js';
import {
  invitationMail,
  platformRoleGrantedMail,
} from '../mail/identity-mails.js';
import { AccountsRepository } from '../repositories/accounts.repository.js';
import { OneTimeTokensRepository } from '../repositories/one-time-tokens.repository.js';

const INVITATION_TTL_DAYS = 7;

export interface PlatformStaffMember {
  userId: string | null;
  email: string;
  fullName: string | null;
  roles: PlatformRole[];
  /** INVITED until the invitation is accepted. */
  status: 'ACTIVE' | 'INVITED';
}

/** UC-19 step 4: System Admin and Superadmin accounts. */
@Injectable()
export class PlatformStaff {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly oneTimeTokens: OneTimeTokensRepository,
    private readonly mailer: Mailer,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async list(): Promise<PlatformStaffMember[]> {
    const [staff, invitations] = await Promise.all([
      this.accounts.findPlatformStaff(),
      this.oneTimeTokens.pendingPlatformInvitations(this.clock.now()),
    ]);
    return [
      ...staff.map((a) => ({
        userId: a.id,
        email: a.email,
        fullName: a.fullName,
        roles: a.platformRoles.map((r) => r.role),
        status: 'ACTIVE' as const,
      })),
      ...invitations.map((i) => ({
        userId: null,
        email: i.email,
        fullName: null,
        roles: [i.platformRole!],
        status: 'INVITED' as const,
      })),
    ];
  }

  /**
   * Gives the role at once to an account that can already sign in;
   * otherwise invites the person, and the role follows on acceptance.
   */
  async appoint(
    actorUserId: string,
    input: { email: string; fullName: string; role: PlatformRole },
  ): Promise<'GRANTED' | 'INVITED'> {
    const { outcome, mail } = await this.grantOrInvite(actorUserId, {
      ...input,
      email: normaliseEmail(input.email),
    });
    await this.mailer.send(mail);
    return outcome;
  }

  /** The last Superadmin cannot be removed (UC-19). */
  @Transactional()
  async revoke(
    actorUserId: string,
    userId: string,
    role: PlatformRole,
  ): Promise<void> {
    if (
      role === 'SUPERADMIN' &&
      (await this.accounts.countPlatformRole('SUPERADMIN')) <= 1
    ) {
      throw DomainError.conflict(
        'LAST_SUPERADMIN',
        'The platform needs at least one Superadmin',
      );
    }
    if (!(await this.accounts.revokePlatformRole(userId, role))) {
      throw DomainError.notFound(
        'PLATFORM_ROLE_NOT_FOUND',
        'The person does not have this role',
        { userId, role },
      );
    }
    await this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId: actorUserId },
      action: 'PLATFORM_ROLE_REVOKED',
      entityType: 'UserAccount',
      entityId: userId,
      data: { role },
    });
  }

  @Transactional()
  private async grantOrInvite(
    actorUserId: string,
    input: { email: string; fullName: string; role: PlatformRole },
  ): Promise<{ outcome: 'GRANTED' | 'INVITED'; mail: MailMessage }> {
    const existing = await this.accounts.findByEmail(input.email);
    if (existing?.platformRoles.some((r) => r.role === input.role)) {
      throw DomainError.conflict(
        'ALREADY_PLATFORM_STAFF',
        'This person already has the role',
        { email: input.email, role: input.role },
      );
    }
    const recipient = {
      to: input.email,
      fullName: existing?.fullName ?? input.fullName,
      locale: existing?.locale ?? ('TR' as const),
    };
    if (existing?.passwordHash) {
      await this.accounts.grantPlatformRole(existing.id, input.role);
      await this.record(
        actorUserId,
        'PLATFORM_ROLE_GRANTED',
        existing.id,
        input,
      );
      return {
        outcome: 'GRANTED',
        mail: platformRoleGrantedMail({ ...recipient, role: input.role }),
      };
    }
    const account =
      existing ??
      (await this.accounts.create({
        email: input.email,
        fullName: input.fullName,
      }));
    const token = generateSecureToken();
    await this.oneTimeTokens.createInvitation({
      institutionId: null,
      email: input.email,
      roles: [],
      platformRole: input.role,
      tokenHash: hashSecureToken(token),
      invitedByUserId: actorUserId,
      expiresAt: new Date(
        this.clock.now().getTime() + INVITATION_TTL_DAYS * 86_400_000,
      ),
    });
    await this.record(actorUserId, 'PLATFORM_STAFF_INVITED', account.id, input);
    const webUrl = this.config.get('APP_WEB_URL', { infer: true });
    return {
      outcome: 'INVITED',
      mail: invitationMail({
        ...recipient,
        institutionName: 'PRUVISION',
        link: `${webUrl}/invitations/${token}`,
        validDays: INVITATION_TTL_DAYS,
      }),
    };
  }

  private record(
    actorUserId: string,
    action: string,
    userId: string,
    input: { role: PlatformRole },
  ): Promise<void> {
    return this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId: actorUserId },
      action,
      entityType: 'UserAccount',
      entityId: userId,
      data: { role: input.role },
    });
  }
}

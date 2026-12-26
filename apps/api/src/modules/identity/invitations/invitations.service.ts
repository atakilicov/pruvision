import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment.js';
import type { Invitation } from '../../../generated/prisma/client.js';
import type { InstitutionRole } from '../../../shared/auth/roles.js';
import {
  generateSecureToken,
  hashSecureToken,
} from '../../../shared/crypto/secure-token.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Mailer, MailMessage } from '../../../shared/mail/mailer.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { type AuditActor, AuditLog } from '../../audit/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { normaliseEmail } from '../domain/email.js';
import { assertAcceptablePassword } from '../domain/password-policy.js';
import {
  addedToInstitutionMail,
  invitationMail,
} from '../mail/identity-mails.js';
import { PasswordHasher } from '../password-hasher.js';
import { AccountsRepository } from '../repositories/accounts.repository.js';
import {
  MembershipsRepository,
  MembershipWithUser,
} from '../repositories/memberships.repository.js';
import { OneTimeTokensRepository } from '../repositories/one-time-tokens.repository.js';

const INVITATION_TTL_DAYS = 7;

export interface InviteInput {
  email: string;
  fullName: string;
  roles: InstitutionRole[];
  memberNumber?: string;
}

/** Who adds the member: an admin in a request, or an import (UC-13). */
export interface MembershipAuthor {
  institutionId: string;
  actor: AuditActor;
  /**
   * False adds the member without any e-mail: no invitation link is made, and
   * an admin sends one later (`sendInvitation`). Used by the SIS sync, whose
   * addresses are built from a template and may not exist.
   */
  notify?: boolean;
}

/** UC-11: inviting users into an institution and accepting the invitation. */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly memberships: MembershipsRepository,
    private readonly oneTimeTokens: OneTimeTokensRepository,
    private readonly institutions: InstitutionDirectory,
    private readonly hasher: PasswordHasher,
    private readonly mailer: Mailer,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  invite(input: InviteInput): Promise<MembershipWithUser> {
    return this.inviteAs(input, {
      institutionId: this.tenant.institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
    });
  }

  async inviteAs(
    input: InviteInput,
    by: MembershipAuthor,
  ): Promise<MembershipWithUser> {
    const { membership, mail } = await this.createMembership(
      { ...input, email: normaliseEmail(input.email) },
      by,
    );
    // Sent only after the transaction has committed.
    if (mail) await this.mailer.send(mail);
    return membership;
  }

  /** Sends a (new) invitation link to a member who has not accepted one yet. */
  async sendInvitation(userId: string): Promise<void> {
    const institutionId = this.tenant.institutionId;
    const membership = await this.memberships.findByUser(institutionId, userId);
    if (!membership) {
      throw DomainError.notFound('USER_NOT_FOUND', 'User not found', {
        userId,
      });
    }
    if (membership.status !== 'INVITED') {
      throw DomainError.conflict(
        'NOT_INVITED',
        'This member has already accepted the invitation',
      );
    }
    const actor = { type: 'USER', userId: this.tenant.user.userId } as const;
    const mail = await this.issueInvitation(institutionId, actor, {
      userId,
      email: membership.user.email,
      fullName: membership.user.fullName,
      locale: membership.user.locale,
      roles: membership.roles,
    });
    await this.mailer.send(mail);
  }

  @Transactional()
  private async issueInvitation(
    institutionId: string,
    actor: AuditActor,
    member: {
      userId: string;
      email: string;
      fullName: string;
      locale: 'TR' | 'EN' | null;
      roles: InstitutionRole[];
    },
  ): Promise<MailMessage> {
    const token = generateSecureToken();
    await this.oneTimeTokens.createInvitation({
      institutionId,
      email: member.email,
      roles: member.roles,
      tokenHash: hashSecureToken(token),
      invitedByUserId: actor.type === 'USER' ? actor.userId : null,
      expiresAt: new Date(
        this.clock.now().getTime() + INVITATION_TTL_DAYS * 86_400_000,
      ),
    });
    await this.audit.record({
      institutionId,
      actor,
      action: 'INVITATION_SENT',
      entityType: 'UserAccount',
      entityId: member.userId,
    });
    const institution = await this.institutions.findById(institutionId);
    const webUrl = this.config.get('APP_WEB_URL', { infer: true });
    return invitationMail({
      to: member.email,
      fullName: member.fullName,
      locale: member.locale ?? 'TR',
      institutionName: institution?.name ?? '',
      link: `${webUrl}/invitations/${token}`,
      validDays: INVITATION_TTL_DAYS,
    });
  }

  async accept(token: string, password: string): Promise<void> {
    const invitation = await this.oneTimeTokens.findUsableInvitation(
      hashSecureToken(token),
      this.clock.now(),
    );
    const account =
      invitation && (await this.accounts.findByEmail(invitation.email));
    if (!account || (!invitation?.institutionId && !invitation?.platformRole)) {
      throw invalidInvitation();
    }

    let passwordHash: string | null = null;
    if (!account.passwordHash) {
      assertAcceptablePassword(password, account.email);
      passwordHash = await this.hasher.hash(password);
    }
    await this.applyAcceptance(invitation, account.id, passwordHash);
  }

  /**
   * UC-11 4b: an existing account gets a new membership instead of a second
   * account. New accounts stay INVITED until the invitation is accepted.
   */
  @Transactional()
  private async createMembership(
    input: InviteInput,
    { institutionId, actor, notify = true }: MembershipAuthor,
  ): Promise<{ membership: MembershipWithUser; mail: MailMessage | null }> {
    const existing = await this.accounts.findByEmail(input.email);
    if (existing?.memberships.some((m) => m.institutionId === institutionId)) {
      throw DomainError.conflict(
        'ALREADY_MEMBER',
        'This person is already a member of the institution',
        { email: input.email },
      );
    }
    const account =
      existing ??
      (await this.accounts.create({
        email: input.email,
        fullName: input.fullName,
      }));
    const status = account.passwordHash ? 'ACTIVE' : 'INVITED';

    try {
      await this.memberships.create({
        institutionId,
        userId: account.id,
        roles: input.roles,
        status,
        memberNumber: input.memberNumber,
      });
    } catch (error) {
      throw isUniqueViolation(error)
        ? DomainError.conflict(
            'MEMBER_NUMBER_TAKEN',
            'This member number is already used',
            {
              memberNumber: input.memberNumber,
            },
          )
        : error;
    }
    await this.audit.record({
      institutionId,
      actor,
      action: 'MEMBERSHIP_CREATED',
      entityType: 'UserAccount',
      entityId: account.id,
      data: { roles: input.roles, status },
    });

    const institution = await this.institutions.findById(institutionId);
    const recipient = {
      to: account.email,
      fullName: account.fullName,
      locale: account.locale ?? 'TR',
      institutionName: institution?.name ?? '',
    };
    let mail: MailMessage | null = null;
    if (!notify) {
      // No link and no mail; see MembershipAuthor.notify.
    } else if (status === 'INVITED') {
      const token = generateSecureToken();
      await this.oneTimeTokens.createInvitation({
        institutionId,
        email: account.email,
        roles: input.roles,
        tokenHash: hashSecureToken(token),
        invitedByUserId: actor.type === 'USER' ? actor.userId : null,
        expiresAt: new Date(
          this.clock.now().getTime() + INVITATION_TTL_DAYS * 86_400_000,
        ),
      });
      const webUrl = this.config.get('APP_WEB_URL', { infer: true });
      mail = invitationMail({
        ...recipient,
        link: `${webUrl}/invitations/${token}`,
        validDays: INVITATION_TTL_DAYS,
      });
    } else {
      mail = addedToInstitutionMail(recipient);
    }

    const membership = await this.memberships.findByUser(
      institutionId,
      account.id,
    );
    if (!membership)
      throw new Error('Membership disappeared inside its own transaction');
    return { membership, mail };
  }

  @Transactional()
  private async applyAcceptance(
    invitation: Invitation,
    userId: string,
    passwordHash: string | null,
  ): Promise<void> {
    if (
      !(await this.oneTimeTokens.markInvitationAccepted(
        invitation.id,
        this.clock.now(),
      ))
    ) {
      throw invalidInvitation();
    }
    if (passwordHash) await this.accounts.setPassword(userId, passwordHash);
    if (invitation.institutionId) {
      await this.memberships.activateInvited(invitation.institutionId, userId);
    }
    if (invitation.platformRole) {
      await this.accounts.grantPlatformRole(userId, invitation.platformRole);
    }
    await this.audit.record({
      institutionId: invitation.institutionId,
      actor: { type: 'USER', userId },
      action: 'INVITATION_ACCEPTED',
      entityType: 'UserAccount',
      entityId: userId,
      ...(invitation.platformRole && {
        data: { platformRole: invitation.platformRole },
      }),
    });
  }
}

function invalidInvitation(): DomainError {
  return DomainError.invalid(
    'INVITATION_INVALID',
    'The invitation link is invalid or has expired',
  );
}

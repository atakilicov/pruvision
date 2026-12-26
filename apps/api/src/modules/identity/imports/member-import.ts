import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { InstitutionRole } from '../../../shared/auth/roles.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { type AuditActor, AuditLog } from '../../audit/index.js';
import { normaliseEmail } from '../domain/email.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountsRepository } from '../repositories/accounts.repository.js';
import { MembershipsRepository } from '../repositories/memberships.repository.js';

export type UpsertOutcome = 'CREATED' | 'UPDATED' | 'UNCHANGED';

/** An existing member found by e-mail or member number. */
export interface ResolvedMember {
  userId: string;
  email: string;
  memberNumber: string | null;
  roles: InstitutionRole[];
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
}

export interface ImportedMember {
  email: string;
  fullName: string;
  roles: InstitutionRole[];
  memberNumber?: string;
}

/**
 * UC-13 / SCN-06: members from an institutional import. New people are
 * invited exactly as in UC-11. Existing members only gain roles and a missing
 * member number; an import never removes roles or overwrites a number.
 */
@Injectable()
export class MemberImport {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly memberships: MembershipsRepository,
    private readonly invitations: InvitationsService,
    private readonly audit: AuditLog,
  ) {}

  async upsert(
    institutionId: string,
    actor: AuditActor,
    member: ImportedMember,
    /** `notify: false` adds new people without sending them an e-mail. */
    options: { notify?: boolean } = {},
  ): Promise<UpsertOutcome> {
    const email = normaliseEmail(member.email);
    const account = await this.accounts.findByEmail(email);
    const membership = account?.memberships.find(
      (m) => m.institutionId === institutionId,
    );
    if (!membership) {
      await this.invitations.inviteAs(
        { ...member, email },
        { institutionId, actor, notify: options.notify },
      );
      return 'CREATED';
    }
    const roles = [...new Set([...membership.roles, ...member.roles])];
    const memberNumber =
      membership.memberNumber === null ? member.memberNumber : undefined;
    if (roles.length === membership.roles.length && !memberNumber) {
      return 'UNCHANGED';
    }
    await this.update(institutionId, actor, membership.id, account!.id, {
      roles,
      memberNumber,
    });
    return 'UPDATED';
  }

  /** Normalised e-mail → member of this institution. */
  async resolveEmails(
    institutionId: string,
    emails: string[],
  ): Promise<Map<string, ResolvedMember>> {
    if (emails.length === 0) return new Map();
    const rows = await this.memberships.findByEmails(institutionId, [
      ...new Set(emails.map(normaliseEmail)),
    ]);
    return new Map(rows.map((r) => [r.user.email, resolved(r)]));
  }

  /** Member number → member of this institution. */
  async resolveMemberNumbers(
    institutionId: string,
    numbers: string[],
  ): Promise<Map<string, ResolvedMember>> {
    if (numbers.length === 0) return new Map();
    const rows = await this.memberships.findByMemberNumbers(institutionId, [
      ...new Set(numbers),
    ]);
    return new Map(rows.map((r) => [r.memberNumber!, resolved(r)]));
  }

  @Transactional()
  private async update(
    institutionId: string,
    actor: AuditActor,
    membershipId: string,
    userId: string,
    change: { roles: InstitutionRole[]; memberNumber?: string },
  ): Promise<void> {
    try {
      await this.memberships.update(institutionId, membershipId, change);
    } catch (error) {
      throw isUniqueViolation(error)
        ? DomainError.conflict(
            'MEMBER_NUMBER_TAKEN',
            'This member number is already used',
            { memberNumber: change.memberNumber },
          )
        : error;
    }
    await this.audit.record({
      institutionId,
      actor,
      action: 'MEMBERSHIP_IMPORTED',
      entityType: 'UserAccount',
      entityId: userId,
      data: change,
    });
  }
}

function resolved(row: {
  userId: string;
  memberNumber: string | null;
  roles: InstitutionRole[];
  status: ResolvedMember['status'];
  user: { email: string };
}): ResolvedMember {
  return {
    userId: row.userId,
    email: row.user.email,
    memberNumber: row.memberNumber,
    roles: row.roles,
    status: row.status,
  };
}

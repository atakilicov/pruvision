import { Injectable } from '@nestjs/common';
import type { InstitutionRole } from '../../shared/auth/roles.js';
import type { MembershipStatus } from './domain/membership.js';
import { MembershipsRepository } from './repositories/memberships.repository.js';

export interface MemberSummary {
  userId: string;
  fullName: string;
  email: string;
  memberNumber: string | null;
  roles: InstitutionRole[];
  status: MembershipStatus;
  /** Preferred language; null when the person has not chosen one. */
  locale: 'TR' | 'EN' | null;
}

/** Read access to an institution's members for other modules. */
@Injectable()
export class MemberDirectory {
  constructor(private readonly memberships: MembershipsRepository) {}

  /** Platform (UC-19): number of members per institution, no names. */
  async countsByInstitution(): Promise<Map<string, number>> {
    const rows = await this.memberships.countByInstitution();
    return new Map(rows.map((r) => [r.institutionId, r._count._all]));
  }

  /** Members among `userIds`; users without a membership are absent from the map. */
  async findMembers(
    institutionId: string,
    userIds: string[],
  ): Promise<Map<string, MemberSummary>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.memberships.findByUsers(institutionId, [
      ...new Set(userIds),
    ]);
    return new Map(
      rows.map((m) => [
        m.userId,
        {
          userId: m.userId,
          fullName: m.user.fullName,
          email: m.user.email,
          memberNumber: m.memberNumber,
          roles: m.roles,
          status: m.status,
          locale: m.user.locale,
        },
      ]),
    );
  }

  async activeAdmins(institutionId: string): Promise<MemberSummary[]> {
    const rows = await this.memberships.findActiveAdmins(institutionId);
    return rows.map((m) => ({
      userId: m.userId,
      fullName: m.user.fullName,
      email: m.user.email,
      memberNumber: m.memberNumber,
      roles: m.roles,
      status: m.status,
      locale: m.user.locale,
    }));
  }

  /**
   * IDs from `userIds` that are not members with `role`. An invited member
   * counts (a person the SIS synchronisation added teaches and is enrolled
   * before accepting the invitation); a deactivated one does not.
   */
  async missingWithRole(
    institutionId: string,
    userIds: string[],
    role: InstitutionRole,
  ): Promise<string[]> {
    const members = await this.findMembers(institutionId, userIds);
    return userIds.filter((id) => {
      const member = members.get(id);
      return (
        !member || member.status === 'INACTIVE' || !member.roles.includes(role)
      );
    });
  }
}

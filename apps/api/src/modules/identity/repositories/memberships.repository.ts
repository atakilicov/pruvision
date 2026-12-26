import { Injectable } from '@nestjs/common';
import type {
  InstitutionRole,
  MembershipStatus,
  Prisma,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

const WITH_USER = {
  user: { include: { deviceBindings: { where: { revokedAt: null } } } },
} satisfies Prisma.MembershipInclude;

export type MembershipWithUser = Prisma.MembershipGetPayload<{
  include: typeof WITH_USER;
}>;

export interface MembershipFilter {
  limit: number;
  cursor?: string;
  role?: InstitutionRole;
  status?: MembershipStatus;
  q?: string;
}

/** Memberships of one institution; every method is scoped by `institutionId`. */
@Injectable()
export class MembershipsRepository {
  constructor(private readonly db: Database) {}

  findPage(
    institutionId: string,
    filter: MembershipFilter,
  ): Promise<MembershipWithUser[]> {
    const search = filter.q
      ? {
          OR: [
            {
              user: {
                fullName: { contains: filter.q, mode: 'insensitive' as const },
              },
            },
            {
              user: {
                email: { contains: filter.q, mode: 'insensitive' as const },
              },
            },
            {
              memberNumber: {
                contains: filter.q,
                mode: 'insensitive' as const,
              },
            },
          ],
        }
      : {};
    return this.db.client.membership.findMany({
      where: {
        institutionId,
        ...(filter.cursor && { id: { gt: filter.cursor } }),
        ...(filter.role && { roles: { has: filter.role } }),
        ...(filter.status && { status: filter.status }),
        ...search,
      },
      include: WITH_USER,
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
    });
  }

  findByUser(
    institutionId: string,
    userId: string,
  ): Promise<MembershipWithUser | null> {
    return this.db.client.membership.findUnique({
      where: { institutionId_userId: { institutionId, userId } },
      include: WITH_USER,
    });
  }

  findByUsers(
    institutionId: string,
    userIds: string[],
  ): Promise<MembershipWithUser[]> {
    return this.db.client.membership.findMany({
      where: { institutionId, userId: { in: userIds } },
      include: WITH_USER,
    });
  }

  /** Platform (UC-19): members per institution, excluding deactivated ones. */
  countByInstitution() {
    return this.db.client.membership.groupBy({
      by: ['institutionId'],
      where: { status: { not: 'INACTIVE' } },
      _count: { _all: true },
    });
  }

  /** Imports: members by (normalised) e-mail address. */
  findByEmails(institutionId: string, emails: string[]) {
    return this.db.client.membership.findMany({
      where: { institutionId, user: { email: { in: emails } } },
      select: {
        userId: true,
        memberNumber: true,
        roles: true,
        status: true,
        user: { select: { email: true } },
      },
    });
  }

  /** Imports: members by institution-specific number. */
  findByMemberNumbers(institutionId: string, numbers: string[]) {
    return this.db.client.membership.findMany({
      where: { institutionId, memberNumber: { in: numbers } },
      select: {
        userId: true,
        memberNumber: true,
        roles: true,
        status: true,
        user: { select: { email: true } },
      },
    });
  }

  findActiveAdmins(institutionId: string): Promise<MembershipWithUser[]> {
    return this.db.client.membership.findMany({
      where: {
        institutionId,
        status: 'ACTIVE',
        roles: { has: 'INSTITUTION_ADMIN' },
      },
      include: WITH_USER,
    });
  }

  countActiveAdmins(institutionId: string): Promise<number> {
    return this.db.client.membership.count({
      where: {
        institutionId,
        status: 'ACTIVE',
        roles: { has: 'INSTITUTION_ADMIN' },
      },
    });
  }

  create(data: {
    institutionId: string;
    userId: string;
    roles: InstitutionRole[];
    status: MembershipStatus;
    memberNumber?: string;
  }) {
    return this.db.client.membership.create({ data });
  }

  async update(
    institutionId: string,
    id: string,
    data: {
      roles?: InstitutionRole[];
      status?: MembershipStatus;
      memberNumber?: string;
    },
  ): Promise<void> {
    await this.db.client.membership.update({
      where: { id, institutionId },
      data,
    });
  }

  async activateInvited(
    institutionId: string,
    userId: string,
  ): Promise<number> {
    const { count } = await this.db.client.membership.updateMany({
      where: { institutionId, userId, status: 'INVITED' },
      data: { status: 'ACTIVE' },
    });
    return count;
  }
}

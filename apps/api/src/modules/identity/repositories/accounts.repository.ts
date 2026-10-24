import { Injectable } from '@nestjs/common';
import type {
  Locale,
  PlatformRole,
  Prisma,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';
import type { LockoutState } from '../domain/login-lockout.js';

const WITH_ACCESS = {
  memberships: true,
  platformRoles: true,
} satisfies Prisma.UserAccountInclude;

export type AccountWithAccess = Prisma.UserAccountGetPayload<{
  include: typeof WITH_ACCESS;
}>;

@Injectable()
export class AccountsRepository {
  constructor(private readonly db: Database) {}

  findByEmail(email: string): Promise<AccountWithAccess | null> {
    return this.db.client.userAccount.findUnique({
      where: { email },
      include: WITH_ACCESS,
    });
  }

  findById(id: string): Promise<AccountWithAccess | null> {
    return this.db.client.userAccount.findUnique({
      where: { id },
      include: WITH_ACCESS,
    });
  }

  /** Platform staff (UC-19): accounts with at least one platform role. */
  findPlatformStaff() {
    return this.db.client.userAccount.findMany({
      where: { platformRoles: { some: {} } },
      include: { platformRoles: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async grantPlatformRole(userId: string, role: PlatformRole): Promise<void> {
    await this.db.client.platformRoleAssignment.upsert({
      where: { userId_role: { userId, role } },
      create: { userId, role },
      update: {},
    });
  }

  async revokePlatformRole(
    userId: string,
    role: PlatformRole,
  ): Promise<boolean> {
    const { count } = await this.db.client.platformRoleAssignment.deleteMany({
      where: { userId, role },
    });
    return count === 1;
  }

  countPlatformRole(role: PlatformRole): Promise<number> {
    return this.db.client.platformRoleAssignment.count({ where: { role } });
  }

  create(data: { email: string; fullName: string }) {
    return this.db.client.userAccount.create({ data });
  }

  async updateLockout(id: string, state: LockoutState): Promise<void> {
    await this.db.client.userAccount.update({ where: { id }, data: state });
  }

  /** Sets the password and clears any lockout. */
  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.db.client.userAccount.update({
      where: { id },
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
    });
  }

  updateProfile(id: string, data: { fullName?: string; locale?: Locale }) {
    return this.db.client.userAccount.update({ where: { id }, data });
  }
}

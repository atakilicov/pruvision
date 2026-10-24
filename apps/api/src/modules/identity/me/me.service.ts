import { Injectable } from '@nestjs/common';
import type { Locale, UserAccount } from '../../../generated/prisma/client.js';
import type { AuthUser } from '../../../shared/auth/auth-user.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import {
  InstitutionDirectory,
  InstitutionSummary,
} from '../../institution/index.js';
import { AccountsRepository } from '../repositories/accounts.repository.js';
import { DeviceBindingsRepository } from '../repositories/device-bindings.repository.js';

export interface MeView {
  account: UserAccount;
  access: AuthUser;
  institution: InstitutionSummary | null;
  phoneBound: boolean;
}

/** The signed-in user's own profile. */
@Injectable()
export class MeService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly bindings: DeviceBindingsRepository,
    private readonly institutions: InstitutionDirectory,
    private readonly tenant: TenantContext,
  ) {}

  async get(): Promise<MeView> {
    const access = this.tenant.user;
    const account = await this.accounts.findById(access.userId);
    if (!account) {
      throw DomainError.unauthenticated(
        'ACCOUNT_NOT_FOUND',
        'The account no longer exists',
      );
    }
    const institution = access.institutionId
      ? ((await this.institutions.findById(access.institutionId)) ?? null)
      : null;
    const phoneBound = (await this.bindings.findActive(access.userId)) !== null;
    return { account, access, institution, phoneBound };
  }

  async update(data: { fullName?: string; locale?: Locale }): Promise<MeView> {
    await this.accounts.updateProfile(this.tenant.user.userId, data);
    return this.get();
  }
}

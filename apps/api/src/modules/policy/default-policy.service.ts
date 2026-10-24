import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import type { InstitutionPolicy } from './domain/policy-rules.js';
import { InstitutionPolicyView, PolicyCatalog } from './policy-catalog.js';
import type { StoredPolicyVersion } from './policy.repository.js';

/** The caller institution's default policy (UC-16). */
@Injectable()
export class DefaultPolicyService {
  constructor(
    private readonly catalog: PolicyCatalog,
    private readonly tenant: TenantContext,
  ) {}

  get(): Promise<InstitutionPolicyView> {
    return this.catalog.institutionPolicy(this.tenant.institutionId);
  }

  set(
    policy: InstitutionPolicy,
    expectedVersion?: number,
  ): Promise<InstitutionPolicyView> {
    return this.catalog.setInstitutionPolicy(
      this.tenant.institutionId,
      policy,
      this.tenant.user.userId,
      expectedVersion,
    );
  }

  versions(): Promise<StoredPolicyVersion[]> {
    return this.catalog.versions(this.tenant.institutionId, null);
  }
}

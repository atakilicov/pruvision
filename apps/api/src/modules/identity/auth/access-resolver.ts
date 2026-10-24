import { Injectable } from '@nestjs/common';
import { InstitutionDirectory } from '../../institution/index.js';
import { availableContexts, LoginContext } from '../domain/login-context.js';
import type { AccountWithAccess } from '../repositories/accounts.repository.js';

/** Works out which contexts an account may sign in to right now. */
@Injectable()
export class AccessResolver {
  constructor(private readonly institutions: InstitutionDirectory) {}

  async contextsOf(account: AccountWithAccess): Promise<LoginContext[]> {
    const institutions = await this.institutions.findByIds(
      account.memberships.map((m) => m.institutionId),
    );
    const candidates = account.memberships.flatMap((membership) => {
      const institution = institutions.get(membership.institutionId);
      if (!institution) return [];
      return [
        {
          membershipId: membership.id,
          institutionId: institution.id,
          institutionName: institution.name,
          institutionActive: institution.status === 'ACTIVE',
          membershipActive: membership.status === 'ACTIVE',
          roles: membership.roles,
        },
      ];
    });
    return availableContexts(
      candidates,
      account.platformRoles.map((assignment) => assignment.role),
    );
  }
}

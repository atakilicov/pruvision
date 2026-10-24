import { DomainError } from '../../../shared/errors/domain-error.js';
import type { InstitutionRole } from '../../../shared/auth/roles.js';

export const MembershipStatus = {
  INVITED: 'INVITED',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type MembershipStatus =
  (typeof MembershipStatus)[keyof typeof MembershipStatus];

export interface MembershipAccess {
  status: MembershipStatus;
  roles: readonly InstitutionRole[];
}

export function isActiveAdmin(membership: MembershipAccess): boolean {
  return (
    membership.status === 'ACTIVE' &&
    membership.roles.includes('INSTITUTION_ADMIN')
  );
}

/** UC-11 4a: the last active Institution Admin cannot lose that status. */
export function assertKeepsAnAdmin(
  before: MembershipAccess,
  after: MembershipAccess,
  activeAdminCount: number,
): void {
  if (isActiveAdmin(before) && !isActiveAdmin(after) && activeAdminCount <= 1) {
    throw DomainError.conflict(
      'LAST_ADMIN',
      'The institution must keep at least one active Institution Admin',
    );
  }
}

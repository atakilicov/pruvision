import type {
  InstitutionRole,
  PlatformRole,
} from '../../../shared/auth/roles.js';

/** What a user can sign in as: one institution membership or the platform. */
export type LoginContext =
  | {
      scope: 'INSTITUTION';
      institutionId: string;
      institutionName: string;
      membershipId: string;
      roles: InstitutionRole[];
    }
  | { scope: 'PLATFORM'; platformRoles: PlatformRole[] };

export interface MembershipCandidate {
  membershipId: string;
  institutionId: string;
  institutionName: string;
  institutionActive: boolean;
  membershipActive: boolean;
  roles: InstitutionRole[];
}

/**
 * UC-01 steps 2–3: active memberships of active institutions, plus the
 * platform scope when the user holds a platform role.
 */
export function availableContexts(
  memberships: MembershipCandidate[],
  platformRoles: PlatformRole[],
): LoginContext[] {
  const contexts: LoginContext[] = memberships
    .filter(
      (m) => m.membershipActive && m.institutionActive && m.roles.length > 0,
    )
    .map((m) => ({
      scope: 'INSTITUTION',
      institutionId: m.institutionId,
      institutionName: m.institutionName,
      membershipId: m.membershipId,
      roles: m.roles,
    }));
  if (platformRoles.length > 0) {
    contexts.push({ scope: 'PLATFORM', platformRoles });
  }
  return contexts;
}

export type ContextChoice =
  { scope: 'INSTITUTION'; institutionId: string } | { scope: 'PLATFORM' };

export function findContext(
  contexts: LoginContext[],
  choice: ContextChoice,
): LoginContext | undefined {
  return contexts.find((context) =>
    choice.scope === 'PLATFORM'
      ? context.scope === 'PLATFORM'
      : context.scope === 'INSTITUTION' &&
        context.institutionId === choice.institutionId,
  );
}

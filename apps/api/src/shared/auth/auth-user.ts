import type { InstitutionRole, PlatformRole } from './roles.js';

/** Claims of a PRUVISION access token (api-design §5.1). */
export interface AccessTokenClaims {
  /** Distinguishes access tokens from other JWTs we sign (e.g. selection tokens). */
  typ: 'access';
  sub: string;
  tid?: string;
  mid?: string;
  roles?: InstitutionRole[];
  prole?: PlatformRole[];
  did?: string;
}

/** The authenticated caller of the current request. */
export interface AuthUser {
  userId: string;
  /** Null for platform tokens. */
  institutionId: string | null;
  membershipId: string | null;
  roles: readonly InstitutionRole[];
  platformRoles: readonly PlatformRole[];
  /** Bound phone of a student on the mobile app. */
  deviceBindingId: string | null;
}

export const AUTH_USER_KEY = 'authUser';

export function toAuthUser(claims: AccessTokenClaims): AuthUser {
  return {
    userId: claims.sub,
    institutionId: claims.tid ?? null,
    membershipId: claims.mid ?? null,
    roles: claims.roles ?? [],
    platformRoles: claims.prole ?? [],
    deviceBindingId: claims.did ?? null,
  };
}

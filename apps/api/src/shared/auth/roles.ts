/** Roles a user can hold inside one institution (Membership.roles). */
export const InstitutionRole = {
  STUDENT: 'STUDENT',
  INSTRUCTOR: 'INSTRUCTOR',
  INSTITUTION_ADMIN: 'INSTITUTION_ADMIN',
} as const;
export type InstitutionRole =
  (typeof InstitutionRole)[keyof typeof InstitutionRole];

/** Platform roles; they never grant access to attendance content (AD-09). */
export const PlatformRole = {
  SYSTEM_ADMIN: 'SYSTEM_ADMIN',
  SUPERADMIN: 'SUPERADMIN',
} as const;
export type PlatformRole = (typeof PlatformRole)[keyof typeof PlatformRole];

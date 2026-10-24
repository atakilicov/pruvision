import type { MeView } from '../me.service.js';

export class InstitutionRefResponse {
  id: string;
  name: string;
}

export class MeResponse {
  userId: string;
  email: string;
  fullName: string;
  locale: 'TR' | 'EN' | null;
  /** Null for platform sessions. */
  institution: InstitutionRefResponse | null;
  membershipId: string | null;
  roles: ('STUDENT' | 'INSTRUCTOR' | 'INSTITUTION_ADMIN')[];
  platformRoles: ('SYSTEM_ADMIN' | 'SUPERADMIN')[];
  phoneBound: boolean;

  static from(view: MeView): MeResponse {
    return {
      userId: view.account.id,
      email: view.account.email,
      fullName: view.account.fullName,
      locale: view.account.locale,
      institution: view.institution
        ? { id: view.institution.id, name: view.institution.name }
        : null,
      membershipId: view.access.membershipId,
      roles: [...view.access.roles],
      platformRoles: [...view.access.platformRoles],
      phoneBound: view.phoneBound,
    };
  }
}

import type { PlatformStaffMember } from '../../../identity/index.js';

export class PlatformStaffResponse {
  /** Null while only invited. */
  userId: string | null;
  email: string;
  fullName: string | null;
  roles: ('SYSTEM_ADMIN' | 'SUPERADMIN')[];
  status: 'ACTIVE' | 'INVITED';

  static from(member: PlatformStaffMember): PlatformStaffResponse {
    return { ...member, roles: [...member.roles] };
  }
}

export class AppointStaffResponse {
  /** GRANTED: the account could already sign in. INVITED: an invitation was sent. */
  outcome: 'GRANTED' | 'INVITED';
}

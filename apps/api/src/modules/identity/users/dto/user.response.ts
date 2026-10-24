import type { MembershipWithUser } from '../../repositories/memberships.repository.js';

export class BoundPhoneResponse {
  platform: 'IOS' | 'ANDROID';
  model: string | null;
  boundAt: Date;
}

export class UserResponse {
  userId: string;
  membershipId: string;
  email: string;
  fullName: string;
  roles: ('STUDENT' | 'INSTRUCTOR' | 'INSTITUTION_ADMIN')[];
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  memberNumber: string | null;
  /** The student's bound phone (NFR-S2), if any. */
  phone: BoundPhoneResponse | null;
  createdAt: Date;

  static from(membership: MembershipWithUser): UserResponse {
    const binding = membership.user.deviceBindings[0];
    return {
      userId: membership.userId,
      membershipId: membership.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      roles: membership.roles,
      status: membership.status,
      memberNumber: membership.memberNumber,
      phone: binding
        ? {
            platform: binding.platform,
            model: binding.model,
            boundAt: binding.boundAt,
          }
        : null,
      createdAt: membership.createdAt,
    };
  }
}

export class UserPageResponse {
  items: UserResponse[];
  nextCursor: string | null;
}

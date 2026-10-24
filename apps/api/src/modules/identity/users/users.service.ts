import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { InstitutionRole } from '../../../shared/auth/roles.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { assertKeepsAnAdmin } from '../domain/membership.js';
import { DeviceBindingsRepository } from '../repositories/device-bindings.repository.js';
import {
  MembershipFilter,
  MembershipsRepository,
  MembershipWithUser,
} from '../repositories/memberships.repository.js';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository.js';

/** UC-11: users and roles of the caller's institution. */
@Injectable()
export class UsersService {
  constructor(
    private readonly memberships: MembershipsRepository,
    private readonly bindings: DeviceBindingsRepository,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(
    filter: MembershipFilter,
  ): Promise<CursorPage<MembershipWithUser>> {
    const rows = await this.memberships.findPage(
      this.tenant.institutionId,
      filter,
    );
    return toCursorPage(rows, filter.limit);
  }

  async get(userId: string): Promise<MembershipWithUser> {
    const membership = await this.memberships.findByUser(
      this.tenant.institutionId,
      userId,
    );
    if (!membership) {
      throw DomainError.notFound('USER_NOT_FOUND', 'User not found', {
        userId,
      });
    }
    return membership;
  }

  /** New roles reach the user's access token at the next refresh (≤ 15 min). */
  @Transactional()
  async setRoles(
    userId: string,
    roles: InstitutionRole[],
  ): Promise<MembershipWithUser> {
    const membership = await this.get(userId);
    await this.assertKeepsAnAdmin(membership, {
      status: membership.status,
      roles,
    });
    await this.memberships.update(this.tenant.institutionId, membership.id, {
      roles,
    });
    await this.record('ROLES_CHANGED', userId, {
      from: membership.roles,
      to: roles,
    });
    return this.get(userId);
  }

  @Transactional()
  async deactivate(userId: string): Promise<MembershipWithUser> {
    const membership = await this.get(userId);
    if (membership.status === 'INACTIVE') return membership;
    await this.assertKeepsAnAdmin(membership, {
      status: 'INACTIVE',
      roles: membership.roles,
    });
    await this.memberships.update(this.tenant.institutionId, membership.id, {
      status: 'INACTIVE',
    });
    await this.refreshTokens.revokeWhere(
      { membershipId: membership.id },
      this.clock.now(),
    );
    await this.record('MEMBERSHIP_DEACTIVATED', userId);
    return this.get(userId);
  }

  @Transactional()
  async activate(userId: string): Promise<MembershipWithUser> {
    const membership = await this.get(userId);
    if (membership.status === 'ACTIVE') return membership;
    if (membership.status === 'INVITED') {
      throw DomainError.conflict(
        'INVITATION_PENDING',
        'The user has not accepted the invitation yet',
      );
    }
    await this.memberships.update(this.tenant.institutionId, membership.id, {
      status: 'ACTIVE',
    });
    await this.record('MEMBERSHIP_ACTIVATED', userId);
    return this.get(userId);
  }

  /** NFR-S2: lets a student bind a new phone, e.g. after losing the old one. */
  @Transactional()
  async resetDeviceBinding(userId: string): Promise<void> {
    await this.get(userId);
    const binding = await this.bindings.findActive(userId);
    if (!binding) {
      throw DomainError.notFound(
        'DEVICE_BINDING_NOT_FOUND',
        'The user has no bound phone',
      );
    }
    const now = this.clock.now();
    await this.bindings.revoke(binding.id, now);
    await this.refreshTokens.revokeWhere({ deviceBindingId: binding.id }, now);
    await this.record('DEVICE_BINDING_RESET', userId, {
      bindingId: binding.id,
    });
  }

  private async assertKeepsAnAdmin(
    before: MembershipWithUser,
    after: Pick<MembershipWithUser, 'status' | 'roles'>,
  ): Promise<void> {
    const activeAdmins = await this.memberships.countActiveAdmins(
      this.tenant.institutionId,
    );
    assertKeepsAnAdmin(before, after, activeAdmins);
  }

  private record(
    action: string,
    userId: string,
    data?: Record<string, unknown>,
  ) {
    return this.audit.record({
      institutionId: this.tenant.institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action,
      entityType: 'UserAccount',
      entityId: userId,
      data,
    });
  }
}

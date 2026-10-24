import { Injectable } from '@nestjs/common';
import type {
  InstitutionRole,
  Invitation,
  PasswordReset,
  PlatformRole,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

/** Single-use tokens sent by e-mail: password resets and invitations. */
@Injectable()
export class OneTimeTokensRepository {
  constructor(private readonly db: Database) {}

  async createPasswordReset(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.client.passwordReset.create({ data });
  }

  findUsablePasswordReset(
    tokenHash: string,
    now: Date,
  ): Promise<PasswordReset | null> {
    return this.db.client.passwordReset.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
    });
  }

  async markPasswordResetUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.db.client.passwordReset.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }

  /** An institution invitation (roles) or a platform invitation (platformRole). */
  async createInvitation(data: {
    institutionId: string | null;
    email: string;
    roles: InstitutionRole[];
    platformRole?: PlatformRole;
    tokenHash: string;
    invitedByUserId: string | null;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.client.invitation.create({ data });
  }

  findUsableInvitation(
    tokenHash: string,
    now: Date,
  ): Promise<Invitation | null> {
    return this.db.client.invitation.findFirst({
      where: { tokenHash, acceptedAt: null, expiresAt: { gt: now } },
    });
  }

  pendingPlatformInvitations(now: Date) {
    return this.db.client.invitation.findMany({
      where: {
        platformRole: { not: null },
        acceptedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markInvitationAccepted(id: string, at: Date): Promise<boolean> {
    const { count } = await this.db.client.invitation.updateMany({
      where: { id, acceptedAt: null },
      data: { acceptedAt: at },
    });
    return count === 1;
  }
}

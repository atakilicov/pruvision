import { Injectable } from '@nestjs/common';
import type { Prisma, RefreshToken } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly db: Database) {}

  create(data: Prisma.RefreshTokenUncheckedCreateInput): Promise<RefreshToken> {
    return this.db.client.refreshToken.create({ data });
  }

  findByHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.db.client.refreshToken.findUnique({ where: { tokenHash } });
  }

  /**
   * Revokes one token only if it is still active. Returns false when another
   * request revoked it first, which the caller treats as token reuse.
   */
  async revokeIfActive(
    id: string,
    at: Date,
    replacedById?: string,
  ): Promise<boolean> {
    const { count } = await this.db.client.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: at, replacedById },
    });
    return count === 1;
  }

  async linkReplacement(id: string, replacedById: string): Promise<void> {
    await this.db.client.refreshToken.update({
      where: { id },
      data: { replacedById },
    });
  }

  async revokeWhere(
    where: Prisma.RefreshTokenWhereInput,
    at: Date,
  ): Promise<void> {
    await this.db.client.refreshToken.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: at },
    });
  }
}

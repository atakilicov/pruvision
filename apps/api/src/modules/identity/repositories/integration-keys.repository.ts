import { Injectable } from '@nestjs/common';
import type { IntegrationApiKey } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class IntegrationKeysRepository {
  constructor(private readonly db: Database) {}

  create(data: {
    institutionId: string;
    name: string;
    keyPrefix: string;
    keyHash: string;
    scopes: string[];
    createdByUserId: string;
  }): Promise<IntegrationApiKey> {
    return this.db.client.integrationApiKey.create({ data });
  }

  list(institutionId: string): Promise<IntegrationApiKey[]> {
    return this.db.client.integrationApiKey.findMany({
      where: { institutionId },
      orderBy: { createdAt: 'desc' },
    });
  }

  findById(institutionId: string, id: string) {
    return this.db.client.integrationApiKey.findFirst({
      where: { id, institutionId },
    });
  }

  findActiveByHash(keyHash: string) {
    return this.db.client.integrationApiKey.findFirst({
      where: { keyHash, revokedAt: null },
    });
  }

  async revoke(id: string, at: Date): Promise<void> {
    await this.db.client.integrationApiKey.update({
      where: { id },
      data: { revokedAt: at },
    });
  }

  async touch(id: string, at: Date): Promise<void> {
    await this.db.client.integrationApiKey.update({
      where: { id },
      data: { lastUsedAt: at },
    });
  }
}

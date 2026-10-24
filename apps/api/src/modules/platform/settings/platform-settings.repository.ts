import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class PlatformSettingsRepository {
  constructor(private readonly db: Database) {}

  all() {
    return this.db.client.platformSetting.findMany();
  }

  async put(
    key: string,
    value: Prisma.InputJsonValue,
    userId: string,
  ): Promise<void> {
    await this.db.client.platformSetting.upsert({
      where: { key },
      create: { key, value, updatedByUserId: userId },
      update: { value, updatedByUserId: userId },
    });
  }
}

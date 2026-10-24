import { Injectable } from '@nestjs/common';
import type {
  MobileOS,
  StudentDeviceBinding,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class DeviceBindingsRepository {
  constructor(private readonly db: Database) {}

  findActive(userId: string): Promise<StudentDeviceBinding | null> {
    return this.db.client.studentDeviceBinding.findFirst({
      where: { userId, revokedAt: null },
    });
  }

  findById(id: string): Promise<StudentDeviceBinding | null> {
    return this.db.client.studentDeviceBinding.findUnique({ where: { id } });
  }

  create(data: {
    userId: string;
    installationId: string;
    platform: MobileOS;
    model: string | null;
  }): Promise<StudentDeviceBinding> {
    return this.db.client.studentDeviceBinding.create({ data });
  }

  async revoke(id: string, at: Date): Promise<void> {
    await this.db.client.studentDeviceBinding.update({
      where: { id },
      data: { revokedAt: at },
    });
  }
}

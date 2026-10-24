import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { AuditLog } from '../../audit/index.js';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type PlatformSettings,
} from './platform-settings.js';
import { PlatformSettingsRepository } from './platform-settings.repository.js';

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly settings: PlatformSettingsRepository,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
  ) {}

  async current(): Promise<PlatformSettings> {
    const stored = Object.fromEntries(
      (await this.settings.all()).map((s) => [s.key, s.value]),
    );
    const keys = Object.keys(
      DEFAULT_PLATFORM_SETTINGS,
    ) as (keyof PlatformSettings)[];
    return Object.fromEntries(
      keys.map((k) => [
        k,
        k in stored ? stored[k] : DEFAULT_PLATFORM_SETTINGS[k],
      ]),
    ) as unknown as PlatformSettings;
  }

  @Transactional()
  async update(change: Partial<PlatformSettings>): Promise<PlatformSettings> {
    const userId = this.tenant.user.userId;
    for (const [key, value] of Object.entries(change)) {
      if (value === undefined) continue;
      await this.settings.put(key, value as Prisma.InputJsonValue, userId);
    }
    await this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId },
      action: 'PLATFORM_SETTINGS_CHANGED',
      entityType: 'PlatformSetting',
      data: change,
    });
    return this.current();
  }
}

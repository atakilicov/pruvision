import { Injectable } from '@nestjs/common';
import type {
  DeviceAlert,
  DeviceAlertStatus,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AlertsRepository } from '../repositories/alerts.repository.js';

/** UC-15 2a: device alerts of the institution. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly alerts: AlertsRepository,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  list(status?: DeviceAlertStatus): Promise<DeviceAlert[]> {
    return this.alerts.list(this.tenant.institutionId, status);
  }

  /** Marks an open alert as seen; it still closes by itself when the device recovers. */
  async acknowledge(id: string): Promise<DeviceAlert> {
    const institutionId = this.tenant.institutionId;
    const alert = await this.alerts.findById(institutionId, id);
    if (!alert)
      throw DomainError.notFound('ALERT_NOT_FOUND', 'Alert not found', { id });
    if (
      !(await this.alerts.acknowledge(
        id,
        this.tenant.user.userId,
        this.clock.now(),
      ))
    ) {
      throw DomainError.conflict(
        'ALERT_NOT_OPEN',
        'Only open alerts can be acknowledged',
        { status: alert.status },
      );
    }
    return (await this.alerts.findById(institutionId, id))!;
  }
}

import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { AttendanceStatistics } from '../../attendance/index.js';
import { DeviceFleet, type FleetSummary } from '../../devices/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { localDay } from '../domain/local-day.js';

export interface InstitutionDashboard {
  /** Today in the institution's time zone, YYYY-MM-DD. */
  date: string;
  sessions: { today: number; live: number; ended: number; cancelled: number };
  records: { verifiedToday: number; awaitingReview: number };
  devices: FleetSummary;
}

/** W02: today's figures for the Institution Admin. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly scheduling: SchedulingFacade,
    private readonly attendance: AttendanceStatistics,
    private readonly devices: DeviceFleet,
    private readonly institutions: InstitutionDirectory,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async institution(): Promise<InstitutionDashboard> {
    const institutionId = this.tenant.institutionId;
    const now = this.clock.now();
    const institution = await this.institutions.findById(institutionId);
    const day = localDay(now, institution?.timeZone ?? 'Europe/Istanbul');
    const [states, verifiedToday, awaitingReview, devices] = await Promise.all([
      this.scheduling.sessionStateCountsBetween(
        institutionId,
        day.from,
        day.to,
      ),
      this.attendance.verifiedBetween(institutionId, day.from, day.to),
      this.attendance.awaitingReview(institutionId),
      this.devices.summary(institutionId, now),
    ]);
    const cancelled = states.CANCELLED ?? 0;
    const all = Object.values(states).reduce((sum, n) => sum + n, 0);
    return {
      date: day.date,
      sessions: {
        today: all - cancelled,
        live: (states.ACTIVE ?? 0) + (states.PAUSED ?? 0),
        ended: states.ENDED ?? 0,
        cancelled,
      },
      records: { verifiedToday, awaitingReview },
      devices,
    };
  }
}

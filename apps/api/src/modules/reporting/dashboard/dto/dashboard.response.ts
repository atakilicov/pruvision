import type { InstitutionDashboard } from '../dashboard.service.js';

export class DashboardSessionsResponse {
  /** Sessions starting today that were not cancelled. */
  today: number;
  /** Running or paused now. */
  live: number;
  ended: number;
  cancelled: number;
}

export class DashboardRecordsResponse {
  /** Records the rule engine verified today. */
  verifiedToday: number;
  /** All records waiting for a manual decision. */
  awaitingReview: number;
}

export class DashboardDevicesResponse {
  total: number;
  online: number;
  safeHold: number;
  openAlerts: number;
}

export class InstitutionDashboardResponse {
  /** Today in the institution's time zone, YYYY-MM-DD. */
  date: string;
  sessions: DashboardSessionsResponse;
  records: DashboardRecordsResponse;
  devices: DashboardDevicesResponse;

  static from(dashboard: InstitutionDashboard): InstitutionDashboardResponse {
    return dashboard;
  }
}

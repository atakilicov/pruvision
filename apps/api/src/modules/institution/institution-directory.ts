import { Injectable } from '@nestjs/common';
import { InstitutionsRepository } from './institutions.repository.js';

export type InstitutionStatus = 'ACTIVE' | 'SUSPENDED';

export const DEFAULT_TIME_ZONE = 'Europe/Istanbul';
export const DEFAULT_DEVICE_OFFLINE_ALERT_MINUTES = 15;
export const DEFAULT_EVIDENCE_RETENTION_DAYS = 365;
export const DEFAULT_RECORD_RETENTION_DAYS = 1825;

export interface InstitutionSummary {
  id: string;
  name: string;
  status: InstitutionStatus;
  /** IANA zone in which timetable times are given. */
  timeZone: string;
  defaultLocale: 'TR' | 'EN';
  /** A Physical Master silent for longer raises DEVICE_OFFLINE (UC-15 2a). */
  deviceOfflineAlertMinutes: number;
  /** UC-17: how long evidence and records are kept. */
  evidenceRetentionDays: number;
  recordRetentionDays: number;
}

type InstitutionRow = Awaited<
  ReturnType<InstitutionsRepository['findByIds']>
>[number];

/** Read access to institutions for other modules (e.g. identity checks suspension at login). */
@Injectable()
export class InstitutionDirectory {
  constructor(private readonly institutions: InstitutionsRepository) {}

  async findByIds(ids: string[]): Promise<Map<string, InstitutionSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await this.institutions.findByIds([...new Set(ids)]);
    return new Map(rows.map((row) => [row.id, toSummary(row)]));
  }

  async findById(id: string): Promise<InstitutionSummary | undefined> {
    return (await this.findByIds([id])).get(id);
  }

  /** System jobs: every institution, suspended ones included. */
  async all(): Promise<InstitutionSummary[]> {
    return (await this.institutions.findAll()).map(toSummary);
  }
}

function toSummary(row: InstitutionRow): InstitutionSummary {
  const settings = row.settings;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    timeZone: settings?.timeZone ?? DEFAULT_TIME_ZONE,
    defaultLocale: settings?.defaultLocale ?? 'TR',
    deviceOfflineAlertMinutes:
      settings?.deviceOfflineAlertMinutes ??
      DEFAULT_DEVICE_OFFLINE_ALERT_MINUTES,
    evidenceRetentionDays:
      settings?.evidenceRetentionDays ?? DEFAULT_EVIDENCE_RETENTION_DAYS,
    recordRetentionDays:
      settings?.recordRetentionDays ?? DEFAULT_RECORD_RETENTION_DAYS,
  };
}

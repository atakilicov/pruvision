import { DomainError } from '../../shared/errors/domain-error.js';

export interface SettingsChange {
  defaultLocale?: 'TR' | 'EN';
  timeZone?: string;
  evidenceRetentionDays?: number;
  recordRetentionDays?: number;
  deviceOfflineAlertMinutes?: number;
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** UC-17: records are kept at least as long as the evidence they are based on. */
export function assertValidSettings(
  next: Required<Omit<SettingsChange, 'defaultLocale'>>,
): void {
  if (!isTimeZone(next.timeZone)) {
    throw DomainError.invalid('TIME_ZONE_INVALID', 'Unknown time zone', {
      timeZone: next.timeZone,
    });
  }
  if (next.recordRetentionDays < next.evidenceRetentionDays) {
    throw DomainError.invalid(
      'RETENTION_INVALID',
      'Attendance records must be kept at least as long as the evidence they are based on',
    );
  }
}

import type {
  Institution,
  InstitutionSettings,
} from '../../../generated/prisma/client.js';

export class InstitutionSettingsResponse {
  defaultLocale: 'TR' | 'EN';
  timeZone: string;
  evidenceRetentionDays: number;
  recordRetentionDays: number;
  deviceOfflineAlertMinutes: number;
  updatedAt: Date;

  static from(settings: InstitutionSettings): InstitutionSettingsResponse {
    return {
      defaultLocale: settings.defaultLocale,
      timeZone: settings.timeZone,
      evidenceRetentionDays: settings.evidenceRetentionDays,
      recordRetentionDays: settings.recordRetentionDays,
      deviceOfflineAlertMinutes: settings.deviceOfflineAlertMinutes,
      updatedAt: settings.updatedAt,
    };
  }
}

export class InstitutionResponse {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  timeZone: string;
  defaultLocale: 'TR' | 'EN';

  static from({
    institution,
    settings,
  }: {
    institution: Institution;
    settings: InstitutionSettings;
  }): InstitutionResponse {
    return {
      id: institution.id,
      name: institution.name,
      slug: institution.slug,
      status: institution.status,
      timeZone: settings.timeZone,
      defaultLocale: settings.defaultLocale,
    };
  }
}

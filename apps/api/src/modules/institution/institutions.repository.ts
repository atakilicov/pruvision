import { Injectable } from '@nestjs/common';
import type {
  Institution,
  InstitutionSettings,
  Prisma,
} from '../../generated/prisma/client.js';
import type { SettingsChange } from './domain-settings.js';
import { Database } from '../../shared/prisma/database.js';

const SUMMARY = {
  id: true,
  name: true,
  status: true,
  settings: {
    select: {
      timeZone: true,
      defaultLocale: true,
      deviceOfflineAlertMinutes: true,
      evidenceRetentionDays: true,
      recordRetentionDays: true,
    },
  },
} satisfies Prisma.InstitutionSelect;

@Injectable()
export class InstitutionsRepository {
  constructor(private readonly db: Database) {}

  findByIds(ids: string[]) {
    return this.db.client.institution.findMany({
      where: { id: { in: ids } },
      select: SUMMARY,
    });
  }

  findAll() {
    return this.db.client.institution.findMany({
      select: SUMMARY,
      orderBy: { name: 'asc' },
    });
  }

  findById(id: string): Promise<Institution | null> {
    return this.db.client.institution.findUnique({ where: { id } });
  }

  listAll(): Promise<Institution[]> {
    return this.db.client.institution.findMany({ orderBy: { name: 'asc' } });
  }

  create(input: {
    name: string;
    slug: string;
    defaultLocale: 'TR' | 'EN';
    timeZone: string;
  }): Promise<Institution> {
    return this.db.client.institution.create({
      data: {
        name: input.name,
        slug: input.slug,
        settings: {
          create: {
            defaultLocale: input.defaultLocale,
            timeZone: input.timeZone,
          },
        },
      },
    });
  }

  update(
    id: string,
    data: { name?: string; status?: 'ACTIVE' | 'SUSPENDED' },
  ): Promise<Institution> {
    return this.db.client.institution.update({ where: { id }, data });
  }

  /** The settings row, created with the schema defaults on first use. */
  settings(institutionId: string): Promise<InstitutionSettings> {
    return this.db.client.institutionSettings.upsert({
      where: { institutionId },
      create: { institutionId },
      update: {},
    });
  }

  updateSettings(
    institutionId: string,
    data: SettingsChange,
  ): Promise<InstitutionSettings> {
    return this.db.client.institutionSettings.upsert({
      where: { institutionId },
      create: { ...data, institutionId },
      update: data,
    });
  }
}

import { Injectable } from '@nestjs/common';
import type { PolicyVersion as PolicyRow } from '../../generated/prisma/client.js';
import { Database } from '../../shared/prisma/database.js';
import type { InstructorLimits, PolicyRules } from './domain/policy-rules.js';

export interface StoredPolicyVersion {
  id: string;
  scope: 'INSTITUTION' | 'COURSE';
  courseId: string | null;
  version: number;
  rules: PolicyRules;
  /** INSTITUTION scope only. */
  minAttendanceRatio: number | null;
  limits: InstructorLimits | null;
  createdByUserId: string;
  createdAt: Date;
  retiredAt: Date | null;
}

export interface NewPolicyVersion {
  institutionId: string;
  courseId: string | null;
  version: number;
  rules: PolicyRules;
  minAttendanceRatio?: number;
  limits?: InstructorLimits;
  createdByUserId: string;
}

/** Policy versions are immutable rows; every method is scoped by `institutionId`. */
@Injectable()
export class PolicyRepository {
  constructor(private readonly db: Database) {}

  /**
   * Serialises version creation for one scope until the transaction ends.
   * A unique index cannot do this for the institution scope, whose courseId is NULL.
   */
  async lockScope(
    institutionId: string,
    courseId: string | null,
  ): Promise<void> {
    const key = `policy:${institutionId}:${courseId ?? 'default'}`;
    await this.db.client
      .$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  async latestInstitution(
    institutionId: string,
  ): Promise<StoredPolicyVersion | null> {
    const row = await this.db.client.policyVersion.findFirst({
      where: { institutionId, scope: 'INSTITUTION' },
      orderBy: { version: 'desc' },
    });
    return row && toStored(row);
  }

  /** The course override in force, or null when the course follows the default. */
  async activeCourse(
    institutionId: string,
    courseId: string,
  ): Promise<StoredPolicyVersion | null> {
    const row = await this.db.client.policyVersion.findFirst({
      where: { institutionId, scope: 'COURSE', courseId, retiredAt: null },
      orderBy: { version: 'desc' },
    });
    return row && toStored(row);
  }

  async lastVersionNumber(
    institutionId: string,
    courseId: string | null,
  ): Promise<number> {
    const row = await this.db.client.policyVersion.findFirst({
      where: {
        institutionId,
        scope: courseId ? 'COURSE' : 'INSTITUTION',
        courseId,
      },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    return row?.version ?? 0;
  }

  async list(
    institutionId: string,
    courseId: string | null,
  ): Promise<StoredPolicyVersion[]> {
    const rows = await this.db.client.policyVersion.findMany({
      where: {
        institutionId,
        scope: courseId ? 'COURSE' : 'INSTITUTION',
        courseId,
      },
      orderBy: { version: 'desc' },
    });
    return rows.map(toStored);
  }

  async create(data: NewPolicyVersion): Promise<StoredPolicyVersion> {
    const row = await this.db.client.policyVersion.create({
      data: {
        institutionId: data.institutionId,
        scope: data.courseId ? 'COURSE' : 'INSTITUTION',
        courseId: data.courseId,
        version: data.version,
        ...data.rules,
        minAttendanceRatio: data.minAttendanceRatio,
        ...data.limits,
        createdByUserId: data.createdByUserId,
      },
    });
    return toStored(row);
  }

  /** Retires every override of the course, so the default applies again. */
  async retireCourse(
    institutionId: string,
    courseId: string,
    at: Date,
  ): Promise<number> {
    const { count } = await this.db.client.policyVersion.updateMany({
      where: { institutionId, scope: 'COURSE', courseId, retiredAt: null },
      data: { retiredAt: at },
    });
    return count;
  }
}

function toStored(row: PolicyRow): StoredPolicyVersion {
  const hasLimits =
    row.windowCountMin !== null &&
    row.windowCountMax !== null &&
    row.toleranceMinutesMax !== null;
  return {
    id: row.id,
    scope: row.scope,
    courseId: row.courseId,
    version: row.version,
    rules: {
      windowCount: row.windowCount,
      requiredCount: row.requiredCount,
      toleranceMinutes: row.toleranceMinutes,
      additionalEvidenceAllowed: row.additionalEvidenceAllowed,
    },
    minAttendanceRatio: row.minAttendanceRatio?.toNumber() ?? null,
    limits: hasLimits
      ? {
          windowCountMin: row.windowCountMin as number,
          windowCountMax: row.windowCountMax as number,
          toleranceMinutesMax: row.toleranceMinutesMax as number,
        }
      : null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    retiredAt: row.retiredAt,
  };
}

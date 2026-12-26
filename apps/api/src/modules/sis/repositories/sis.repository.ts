import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  SisConnection,
  SisEnrolment,
  SisSectionLink,
  SisSyncRun,
  SisSyncStatus,
  SisSyncTrigger,
  SisTermLink,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

export interface ConnectionData {
  baseUrl: string;
  studentEmailTemplate: string;
  syncHourLocal: number;
  enabled: boolean;
  inviteNewMembers: boolean;
}

/** Connection, links and runs of the `sis` module. */
@Injectable()
export class SisRepository {
  constructor(private readonly db: Database) {}

  findConnection(institutionId: string): Promise<SisConnection | null> {
    return this.db.client.sisConnection.findUnique({
      where: { institutionId },
    });
  }

  /** System jobs, all institutions. */
  enabledConnections(): Promise<SisConnection[]> {
    return this.db.client.sisConnection.findMany({ where: { enabled: true } });
  }

  /** Saving a connection clears its last error, so that work held back by it resumes. */
  saveConnection(
    institutionId: string,
    data: ConnectionData,
    key?: { apiKey: Uint8Array<ArrayBuffer>; apiKeyPrefix: string },
  ): Promise<SisConnection> {
    return this.db.client.sisConnection.upsert({
      where: { institutionId },
      create: {
        institutionId,
        ...data,
        apiKey: key?.apiKey ?? new Uint8Array(),
        apiKeyPrefix: key?.apiKeyPrefix ?? '',
      },
      update: { ...data, ...key, lastError: null },
    });
  }

  async noteCheck(
    institutionId: string,
    at: Date,
    error: string | null,
  ): Promise<void> {
    await this.db.client.sisConnection.updateMany({
      where: { institutionId },
      data: { lastCheckedAt: at, lastError: error },
    });
  }

  async noteScheduledSync(institutionId: string, day: Date): Promise<void> {
    await this.db.client.sisConnection.updateMany({
      where: { institutionId },
      data: { lastScheduledSyncOn: day },
    });
  }

  termLinks(institutionId: string): Promise<SisTermLink[]> {
    return this.db.client.sisTermLink.findMany({
      where: { institutionId },
      orderBy: [{ sisYear: 'desc' }, { sisSemester: 'asc' }],
    });
  }

  createTermLink(data: {
    institutionId: string;
    termId: string;
    sisYear: number;
    sisSemester: string;
  }): Promise<SisTermLink> {
    return this.db.client.sisTermLink.create({ data });
  }

  /** Removes the term link with its section links; their enrolments stop counting. */
  async deleteTermLink(institutionId: string, id: string): Promise<void> {
    const links = await this.db.client.sisSectionLink.findMany({
      where: { institutionId, termLinkId: id },
      select: { sectionKey: true },
    });
    await this.db.client.sisEnrolment.updateMany({
      where: {
        institutionId,
        sectionKey: { in: links.map((l) => l.sectionKey) },
      },
      data: { active: false },
    });
    await this.db.client.sisTermLink.deleteMany({
      where: { id, institutionId },
    });
  }

  sectionLinks(
    institutionId: string,
    filter: {
      termLinkId?: string;
      courseId?: string;
      sectionKeys?: string[];
    } = {},
  ): Promise<SisSectionLink[]> {
    return this.db.client.sisSectionLink.findMany({
      where: {
        institutionId,
        ...(filter.termLinkId && { termLinkId: filter.termLinkId }),
        ...(filter.courseId && { courseId: filter.courseId }),
        ...(filter.sectionKeys && { sectionKey: { in: filter.sectionKeys } }),
      },
      orderBy: { sectionKey: 'asc' },
    });
  }

  async isLinkedCourse(
    institutionId: string,
    courseId: string,
  ): Promise<boolean> {
    const count = await this.db.client.sisSectionLink.count({
      where: { institutionId, courseId },
    });
    return count > 0;
  }

  createSectionLink(data: {
    institutionId: string;
    termLinkId: string;
    sectionKey: string;
    courseId: string;
    createdBySync: boolean;
  }): Promise<SisSectionLink> {
    return this.db.client.sisSectionLink.create({ data });
  }

  async moveSectionLink(
    id: string,
    courseId: string,
    createdBySync: boolean,
  ): Promise<void> {
    await this.db.client.sisSectionLink.update({
      where: { id },
      data: { courseId, createdBySync },
    });
  }

  async deleteSectionLink(id: string): Promise<void> {
    await this.db.client.sisSectionLink.delete({ where: { id } });
  }

  /** Students the last run enrolled, for the mass-removal guard. */
  activeEnrolments(institutionId: string) {
    return this.db.client.sisEnrolment.findMany({
      where: { institutionId, active: true },
      select: { courseId: true, studentNo: true },
    });
  }

  enrolmentsOfCourse(courseId: string): Promise<SisEnrolment[]> {
    return this.db.client.sisEnrolment.findMany({ where: { courseId } });
  }

  /** Active students per section key. */
  async activeEnrolmentCounts(
    institutionId: string,
  ): Promise<Map<string, number>> {
    const rows = await this.db.client.sisEnrolment.groupBy({
      by: ['sectionKey'],
      where: { institutionId, active: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.sectionKey, r._count._all]));
  }

  async saveEnrolment(data: {
    institutionId: string;
    courseId: string;
    studentUserId: string;
    sectionKey: string;
    studentNo: string;
  }): Promise<void> {
    const { institutionId, courseId, studentUserId, sectionKey, studentNo } =
      data;
    await this.db.client.sisEnrolment.upsert({
      where: { courseId_studentUserId: { courseId, studentUserId } },
      create: { ...data, active: true },
      update: { institutionId, sectionKey, studentNo, active: true },
    });
  }

  async deactivateEnrolment(id: string): Promise<void> {
    await this.db.client.sisEnrolment.update({
      where: { id },
      data: { active: false },
    });
  }

  async deleteEnrolments(courseId: string, sectionKey: string): Promise<void> {
    await this.db.client.sisEnrolment.deleteMany({
      where: { courseId, sectionKey },
    });
  }

  createRun(data: {
    institutionId: string;
    trigger: SisSyncTrigger;
    startedByUserId: string | null;
    startedAt: Date;
  }): Promise<SisSyncRun> {
    return this.db.client.sisSyncRun.create({ data });
  }

  findRun(institutionId: string, id: string): Promise<SisSyncRun | null> {
    return this.db.client.sisSyncRun.findFirst({
      where: { id, institutionId },
    });
  }

  listRuns(institutionId: string, limit: number): Promise<SisSyncRun[]> {
    return this.db.client.sisSyncRun.findMany({
      where: { institutionId },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }

  updateRun(
    id: string,
    data: {
      status: SisSyncStatus;
      finishedAt?: Date | null;
      counts?: Prisma.InputJsonValue;
      issues?: Prisma.InputJsonValue;
      error?: string | null;
    },
  ): Promise<SisSyncRun> {
    return this.db.client.sisSyncRun.update({ where: { id }, data });
  }

  /** Runs waiting for confirmation are dropped when a newer run starts. */
  async supersedeWaitingRuns(institutionId: string, at: Date): Promise<void> {
    await this.db.client.sisSyncRun.updateMany({
      where: { institutionId, status: 'NEEDS_CONFIRMATION' },
      data: { status: 'FAILED', error: 'SUPERSEDED', finishedAt: at },
    });
  }

  /** After a restart: runs the previous process did not finish. */
  async failInterruptedRuns(at: Date): Promise<number> {
    const { count } = await this.db.client.sisSyncRun.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', error: 'INTERRUPTED', finishedAt: at },
    });
    return count;
  }
}

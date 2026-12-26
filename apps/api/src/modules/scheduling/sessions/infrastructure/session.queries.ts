import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  SessionState,
} from '../../../../generated/prisma/client.js';
import { Database } from '../../../../shared/prisma/database.js';

const SESSION_VIEW = {
  omit: { identifierSecret: true },
  include: {
    course: { select: { code: true, title: true } },
    room: { select: { name: true } },
    windows: { orderBy: { index: 'asc' } },
  },
} satisfies Prisma.AttendanceSessionDefaultArgs;

export type SessionView = Prisma.AttendanceSessionGetPayload<
  typeof SESSION_VIEW
>;

export interface SessionRangeFilter {
  from: Date;
  to: Date;
  courseId?: string;
  state?: SessionState;
}

/** Who may see a session besides admins (api-design §6.4). */
export interface SessionAudience {
  /** Sessions of courses the user teaches. */
  instructorUserId?: string;
  /** Sessions of courses the user is enrolled in. */
  studentUserId?: string;
}

/** Read side of sessions: lists and details for the API. */
@Injectable()
export class SessionQueries {
  constructor(private readonly db: Database) {}

  findInRange(
    institutionId: string,
    filter: SessionRangeFilter,
    audience?: SessionAudience,
  ): Promise<SessionView[]> {
    return this.db.client.attendanceSession.findMany({
      where: {
        institutionId,
        startsAt: { gte: filter.from, lt: filter.to },
        ...(filter.courseId && { courseId: filter.courseId }),
        ...(filter.state && { state: filter.state }),
        ...(audience && { OR: audienceConditions(audience) }),
      },
      ...SESSION_VIEW,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 1000,
    });
  }

  findById(institutionId: string, id: string): Promise<SessionView | null> {
    return this.db.client.attendanceSession.findFirst({
      where: { id, institutionId },
      ...SESSION_VIEW,
    });
  }

  /** True when the user may see the session as instructor or enrolled student. */
  async isInAudience(
    sessionId: string,
    audience: SessionAudience,
  ): Promise<boolean> {
    const count = await this.db.client.attendanceSession.count({
      where: { id: sessionId, OR: audienceConditions(audience) },
    });
    return count > 0;
  }

  /** System job, all institutions: Physical Master sessions whose start time has come. */
  dueToStart(now: Date, limit: number) {
    return this.db.client.attendanceSession.findMany({
      where: {
        state: 'SCHEDULED',
        masterType: 'PHYSICAL',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: { id: true, institutionId: true },
      orderBy: { startsAt: 'asc' },
      take: limit,
    });
  }

  /**
   * System job, all institutions: running sessions whose last window is over,
   * and paused sessions whose last window ended `pausedGraceMs` ago.
   */
  dueToEnd(now: Date, pausedGraceMs: number, limit: number) {
    const pausedCutoff = new Date(now.getTime() - pausedGraceMs);
    return this.db.client.attendanceSession.findMany({
      where: {
        windows: { some: {} },
        OR: [
          { state: 'ACTIVE', windows: { none: { endsAt: { gt: now } } } },
          {
            state: 'PAUSED',
            windows: { none: { endsAt: { gt: pausedCutoff } } },
          },
        ],
      },
      select: { id: true, institutionId: true },
      take: limit,
    });
  }

  /**
   * System job, all institutions: lectures that are over and were never
   * started (the instructor did not open a Mobile Master lecture, or the
   * service was down for a whole Physical Master lecture).
   */
  neverStarted(now: Date, limit: number) {
    return this.db.client.attendanceSession.findMany({
      where: { state: 'SCHEDULED', endsAt: { lte: now } },
      select: { id: true, institutionId: true },
      orderBy: { endsAt: 'asc' },
      take: limit,
    });
  }

  /** Physical Master sessions of a room that are not over (device schedule, api-design §8). */
  roomSessions(institutionId: string, roomId: string, from: Date, to: Date) {
    return this.db.client.attendanceSession.findMany({
      where: {
        institutionId,
        roomId,
        masterType: 'PHYSICAL',
        state: { in: ['SCHEDULED', 'ACTIVE', 'PAUSED'] },
        endsAt: { gt: from },
        startsAt: { lt: to },
      },
      include: {
        course: { select: { code: true, title: true } },
        windows: { orderBy: { index: 'asc' } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  findSummaries(institutionId: string, ids: string[]) {
    return this.db.client.attendanceSession.findMany({
      where: { institutionId, id: { in: ids } },
      select: {
        id: true,
        courseId: true,
        startsAt: true,
        endsAt: true,
        state: true,
      },
    });
  }

  /** Reporting: sessions of a course that were not cancelled, oldest first. */
  courseSessions(
    institutionId: string,
    courseId: string,
    range: { from?: Date; to?: Date },
  ) {
    return this.db.client.attendanceSession.findMany({
      where: {
        institutionId,
        courseId,
        state: { not: 'CANCELLED' },
        ...((range.from || range.to) && {
          startsAt: {
            ...(range.from && { gte: range.from }),
            ...(range.to && { lt: range.to }),
          },
        }),
      },
      select: {
        id: true,
        courseId: true,
        startsAt: true,
        endsAt: true,
        state: true,
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** Reporting: number of sessions per course and state. */
  stateCountsByCourse(institutionId: string, courseIds: string[]) {
    return this.db.client.attendanceSession.groupBy({
      by: ['courseId', 'state'],
      where: { institutionId, courseId: { in: courseIds } },
      _count: { _all: true },
    });
  }

  /** Dashboard: number of sessions per state starting in [from, to). */
  stateCountsBetween(institutionId: string, from: Date, to: Date) {
    return this.db.client.attendanceSession.groupBy({
      by: ['state'],
      where: { institutionId, startsAt: { gte: from, lt: to } },
      _count: { _all: true },
    });
  }

  async encryptedSecret(
    institutionId: string,
    id: string,
  ): Promise<Uint8Array | null> {
    const row = await this.db.client.attendanceSession.findFirst({
      where: { id, institutionId },
      select: { identifierSecret: true },
    });
    return row?.identifierSecret ?? null;
  }

  /** Other sessions in the room that overlap [startsAt, endsAt) and still need it. */
  roomConflicts(
    institutionId: string,
    roomId: string,
    startsAt: Date,
    endsAt: Date,
    excludeId: string,
  ) {
    return this.db.client.attendanceSession.findMany({
      where: {
        institutionId,
        roomId,
        id: { not: excludeId },
        state: { notIn: ['CANCELLED', 'ENDED'] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        course: { select: { code: true } },
      },
    });
  }
}

function audienceConditions(
  audience: SessionAudience,
): Prisma.AttendanceSessionWhereInput[] {
  const conditions: Prisma.AttendanceSessionWhereInput[] = [];
  if (audience.instructorUserId) {
    conditions.push(
      { instructorUserId: audience.instructorUserId },
      {
        course: {
          instructors: { some: { userId: audience.instructorUserId } },
        },
      },
    );
  }
  if (audience.studentUserId) {
    conditions.push({
      course: {
        enrollments: {
          some: { studentUserId: audience.studentUserId, status: 'ENROLLED' },
        },
      },
    });
  }
  return conditions;
}

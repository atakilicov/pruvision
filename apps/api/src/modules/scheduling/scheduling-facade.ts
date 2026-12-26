import { Injectable } from '@nestjs/common';
import { SecretBox } from '../../shared/crypto/secret-box.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { CoursesRepository } from './courses/courses.repository.js';
import { CoursesService } from './courses/courses.service.js';
import { EnrollmentsRepository } from './enrollments/enrollments.repository.js';
import { MemberDirectory } from '../identity/index.js';
import { PolicyCatalog } from '../policy/index.js';
import { RoomsRepository } from './rooms/rooms.repository.js';
import { planWindows } from './sessions/domain/window-plan.js';
import type {
  MasterType,
  SessionState,
} from './sessions/domain/attendance-session.js';
import { SessionQueries } from './sessions/infrastructure/session.queries.js';

/** What attendance needs to verify evidence for a session. */
export interface SessionContext {
  id: string;
  institutionId: string;
  courseId: string;
  roomId: string;
  state: SessionState;
  startsAt: Date;
  endsAt: Date;
  masterType: MasterType;
  additionalEvidenceEnabled: boolean;
  /** Policy snapshot; null before the start. */
  requiredCount: number | null;
  toleranceMinutes: number | null;
  windows: { id: string; index: number; startsAt: Date; endsAt: Date }[];
  /** Decrypted identifier secret. */
  secret: Buffer;
}

export interface SessionSummary {
  id: string;
  courseId: string;
  startsAt: Date;
  endsAt: Date;
  state: SessionState;
}

/** A session as it is reported to another system. */
export interface SessionReport extends SessionSummary {
  masterType: MasterType;
  roomName: string;
}

export interface RoomSummary {
  id: string;
  name: string;
}

/** A session as a Physical Master needs it to broadcast, also while offline. */
export interface RoomScheduleEntry {
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  /** The session's instructor, shown under the course on the display. */
  instructorName: string | null;
  startsAt: Date;
  endsAt: Date;
  state: SessionState;
  toleranceMinutes: number;
  additionalEvidenceEnabled: boolean;
  /** Enrolled students, the denominator of the device's live counter. */
  enrolled: number;
  /**
   * Planned windows. Before the start they are the plan the session clock will
   * create (it starts sessions as of `startsAt` with the current course policy).
   */
  windows: { index: number; startsAt: Date; endsAt: Date }[];
  secret: Buffer;
}

export interface CourseSummary {
  id: string;
  code: string;
  title: string;
  termId: string;
  department: string | null;
}

export type SessionStateCounts = Partial<Record<SessionState, number>>;

/** Public API of the scheduling module for other modules. */
@Injectable()
export class SchedulingFacade {
  constructor(
    private readonly sessions: SessionQueries,
    private readonly enrollments: EnrollmentsRepository,
    private readonly courses: CoursesRepository,
    private readonly courseAccess: CoursesService,
    private readonly rooms: RoomsRepository,
    private readonly catalog: PolicyCatalog,
    private readonly members: MemberDirectory,
    private readonly secretBox: SecretBox,
    private readonly tenant: TenantContext,
  ) {}

  async sessionContext(
    institutionId: string,
    sessionId: string,
  ): Promise<SessionContext | null> {
    const [view, sealed] = await Promise.all([
      this.sessions.findById(institutionId, sessionId),
      this.sessions.encryptedSecret(institutionId, sessionId),
    ]);
    if (!view || !sealed) return null;
    return {
      id: view.id,
      institutionId: view.institutionId,
      courseId: view.courseId,
      roomId: view.roomId,
      state: view.state,
      startsAt: view.startsAt,
      endsAt: view.endsAt,
      masterType: view.masterType,
      additionalEvidenceEnabled: view.additionalEvidenceEnabled,
      requiredCount: view.policyRequiredCount,
      toleranceMinutes: view.policyToleranceMinutes,
      windows: view.windows.map((w) => ({
        id: w.id,
        index: w.index,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
      })),
      secret: this.secretBox.open(sealed),
    };
  }

  isEnrolled(courseId: string, studentUserId: string): Promise<boolean> {
    return this.enrollments.isEnrolled(courseId, studentUserId);
  }

  enrolledStudentIds(courseId: string): Promise<string[]> {
    return this.enrollments.enrolledStudentIds(courseId);
  }

  async courseInstructorIds(
    institutionId: string,
    courseId: string,
  ): Promise<string[]> {
    const course = await this.courses.findById(institutionId, courseId);
    return course?.instructors.map((i) => i.userId) ?? [];
  }

  /** For the current caller: admins manage all courses, instructors their own. */
  async assertCanManageCourse(courseId: string): Promise<void> {
    await this.courseAccess.requireManageable(courseId);
  }

  /** Courses the current caller manages; null means all (admin). */
  async managedCourseIds(): Promise<string[] | null> {
    const { userId, roles } = this.tenant.user;
    if (roles.includes('INSTITUTION_ADMIN')) return null;
    return this.courses.idsTaughtBy(this.tenant.institutionId, userId);
  }

  async sessionSummaries(
    institutionId: string,
    ids: string[],
  ): Promise<Map<string, SessionSummary>> {
    const rows = await this.sessions.findSummaries(institutionId, [
      ...new Set(ids),
    ]);
    return new Map(rows.map((r) => [r.id, r]));
  }

  async sessionReport(
    institutionId: string,
    sessionId: string,
  ): Promise<SessionReport | null> {
    const view = await this.sessions.findById(institutionId, sessionId);
    if (!view) return null;
    return {
      id: view.id,
      courseId: view.courseId,
      startsAt: view.startsAt,
      endsAt: view.endsAt,
      state: view.state,
      masterType: view.masterType,
      roomName: view.room.name,
    };
  }

  async roomSummaries(
    institutionId: string,
    ids: string[],
  ): Promise<Map<string, RoomSummary>> {
    const rows = await this.rooms.findByIds(institutionId, [...new Set(ids)]);
    return new Map(
      rows
        .filter((r) => !r.archivedAt)
        .map((r) => [r.id, { id: r.id, name: r.name }]),
    );
  }

  async roomSchedule(
    institutionId: string,
    roomId: string,
    from: Date,
    to: Date,
  ): Promise<RoomScheduleEntry[]> {
    const sessions = await this.sessions.roomSessions(
      institutionId,
      roomId,
      from,
      to,
    );
    const policies = new Map<
      string,
      Awaited<ReturnType<PolicyCatalog['coursePolicy']>>
    >();
    const enrolled = new Map<string, number>();
    const instructors = await this.members.findMembers(
      institutionId,
      sessions.map((s) => s.instructorUserId),
    );
    const entries: RoomScheduleEntry[] = [];
    for (const s of sessions) {
      if (!enrolled.has(s.courseId)) {
        enrolled.set(
          s.courseId,
          (await this.enrollments.enrolledStudentIds(s.courseId)).length,
        );
      }
      let policy = policies.get(s.courseId);
      if (!policy && s.state === 'SCHEDULED') {
        policy = await this.catalog.coursePolicy(institutionId, s.courseId);
        policies.set(s.courseId, policy);
      }
      entries.push({
        sessionId: s.id,
        courseCode: s.course.code,
        courseTitle: s.course.title,
        instructorName: instructors.get(s.instructorUserId)?.fullName ?? null,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        state: s.state,
        toleranceMinutes:
          s.policyToleranceMinutes ?? policy?.rules.toleranceMinutes ?? 0,
        additionalEvidenceEnabled: s.additionalEvidenceEnabled,
        enrolled: enrolled.get(s.courseId)!,
        windows:
          s.windows.length > 0
            ? s.windows.map((w) => ({
                index: w.index,
                startsAt: w.startsAt,
                endsAt: w.endsAt,
              }))
            : planWindows(s.startsAt, s.endsAt, policy?.rules.windowCount ?? 0),
        secret: this.secretBox.open(s.identifierSecret),
      });
    }
    return entries;
  }

  /** Reporting (UC-10): the course's sessions that were not cancelled, oldest first. */
  courseSessions(
    institutionId: string,
    courseId: string,
    range: { from?: Date; to?: Date } = {},
  ): Promise<SessionSummary[]> {
    return this.sessions.courseSessions(institutionId, courseId, range);
  }

  /** Reporting (UC-17): active courses matching the filter, by code. */
  reportCourses(
    institutionId: string,
    filter: { termId?: string; department?: string; courseId?: string },
  ): Promise<CourseSummary[]> {
    return this.courses.findForReport(institutionId, filter);
  }

  async sessionStateCounts(
    institutionId: string,
    courseIds: string[],
  ): Promise<Map<string, SessionStateCounts>> {
    const rows = await this.sessions.stateCountsByCourse(institutionId, [
      ...new Set(courseIds),
    ]);
    const counts = new Map<string, SessionStateCounts>();
    for (const row of rows) {
      const entry = counts.get(row.courseId) ?? {};
      entry[row.state] = row._count._all;
      counts.set(row.courseId, entry);
    }
    return counts;
  }

  async sessionStateCountsBetween(
    institutionId: string,
    from: Date,
    to: Date,
  ): Promise<SessionStateCounts> {
    const rows = await this.sessions.stateCountsBetween(
      institutionId,
      from,
      to,
    );
    return Object.fromEntries(rows.map((r) => [r.state, r._count._all]));
  }

  async courseSummaries(
    institutionId: string,
    ids: string[],
  ): Promise<Map<string, CourseSummary>> {
    const rows = await this.courses.findSummaries(institutionId, [
      ...new Set(ids),
    ]);
    return new Map(rows.map((r) => [r.id, r]));
  }
}

import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { AttendanceStatistics } from '../../attendance/index.js';
import { MemberDirectory } from '../../identity/index.js';
import { PolicyCatalog } from '../../policy/index.js';
import {
  type CourseSummary,
  SchedulingFacade,
  type SessionSummary,
} from '../../scheduling/index.js';
import {
  addCounts,
  type AttendanceTally,
  isBelowThreshold,
  type StatusCounts,
  tally,
} from '../domain/attendance-tally.js';

export interface CourseReportFilter {
  courseId: string;
  from?: Date;
  to?: Date;
}

export interface InstitutionReportFilter {
  termId?: string;
  department?: string;
  courseId?: string;
}

export interface StudentLine {
  userId: string;
  fullName: string;
  memberNumber: string | null;
  tally: AttendanceTally;
  belowThreshold: boolean;
}

export interface CourseReport {
  course: CourseSummary;
  filter: CourseReportFilter;
  minAttendanceRatio: number;
  /** Sessions that have started (held or running), oldest first. */
  sessions: (SessionSummary & { counts: StatusCounts })[];
  /** Enrolled students and students with records, by name. */
  students: StudentLine[];
  totals: AttendanceTally;
}

export interface CourseLine {
  course: CourseSummary;
  sessionsHeld: number;
  counts: StatusCounts;
  tally: AttendanceTally;
  students: number;
  studentsBelowThreshold: number;
}

export interface InstitutionReport {
  filter: InstitutionReportFilter;
  minAttendanceRatio: number;
  courses: CourseLine[];
  totals: {
    sessionsHeld: number;
    tally: AttendanceTally;
    studentsBelowThreshold: number;
  };
}

/**
 * Builds the UC-10 and UC-17 reports from other modules' public APIs. It takes
 * the institution explicitly, so the export worker can use it; callers check
 * access first.
 */
@Injectable()
export class ReportBuilder {
  constructor(
    private readonly scheduling: SchedulingFacade,
    private readonly attendance: AttendanceStatistics,
    private readonly members: MemberDirectory,
    private readonly policies: PolicyCatalog,
  ) {}

  async courseReport(
    institutionId: string,
    filter: CourseReportFilter,
  ): Promise<CourseReport> {
    const course = (
      await this.scheduling.courseSummaries(institutionId, [filter.courseId])
    ).get(filter.courseId);
    if (!course) throw courseNotFound(filter.courseId);

    const [allSessions, enrolled, minAttendanceRatio] = await Promise.all([
      this.scheduling.courseSessions(institutionId, course.id, filter),
      this.scheduling.enrolledStudentIds(course.id),
      this.minAttendanceRatio(institutionId),
    ]);
    const sessions = allSessions.filter((s) => s.state !== 'SCHEDULED');
    const outcomes = await this.attendance.outcomesOfSessions(
      institutionId,
      sessions.map((s) => s.id),
    );

    const bySession = new Map<string, StatusCounts>();
    const byStudent = new Map<string, StatusCounts>(
      enrolled.map((id) => [id, {}]),
    );
    for (const o of outcomes) {
      addCounts(bySession.get(o.sessionId) ?? setNew(bySession, o.sessionId), {
        [o.status]: 1,
      });
      if (o.anonymisedAt) continue;
      addCounts(
        byStudent.get(o.studentUserId) ?? setNew(byStudent, o.studentUserId),
        { [o.status]: 1 },
      );
    }

    const people = await this.members.findMembers(institutionId, [
      ...byStudent.keys(),
    ]);
    const students = [...byStudent.entries()]
      .flatMap(([userId, counts]) => {
        const person = people.get(userId);
        if (!person) return [];
        const t = tally(counts);
        return [
          {
            userId,
            fullName: person.fullName,
            memberNumber: person.memberNumber,
            tally: t,
            belowThreshold: isBelowThreshold(t.ratio, minAttendanceRatio),
          },
        ];
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr'));

    const total: StatusCounts = {};
    for (const counts of bySession.values()) addCounts(total, counts);
    return {
      course,
      filter,
      minAttendanceRatio,
      sessions: sessions.map((s) => ({
        ...s,
        counts: bySession.get(s.id) ?? {},
      })),
      students,
      totals: tally(total),
    };
  }

  async institutionReport(
    institutionId: string,
    filter: InstitutionReportFilter,
  ): Promise<InstitutionReport> {
    const courses = await this.scheduling.reportCourses(institutionId, filter);
    const ids = courses.map((c) => c.id);
    const [sessionStates, courseCounts, studentCounts, minAttendanceRatio] =
      await Promise.all([
        this.scheduling.sessionStateCounts(institutionId, ids),
        this.attendance.countsByCourse(institutionId, ids),
        this.attendance.countsByCourseAndStudent(institutionId, ids),
        this.minAttendanceRatio(institutionId),
      ]);

    const lines = courses.map((course): CourseLine => {
      const counts = courseCounts.get(course.id) ?? {};
      const students = [...(studentCounts.get(course.id)?.values() ?? [])];
      return {
        course,
        sessionsHeld: sessionStates.get(course.id)?.ENDED ?? 0,
        counts,
        tally: tally(counts),
        students: students.length,
        studentsBelowThreshold: students.filter((c) =>
          isBelowThreshold(tally(c).ratio, minAttendanceRatio),
        ).length,
      };
    });

    const total: StatusCounts = {};
    for (const line of lines) addCounts(total, line.counts);
    return {
      filter,
      minAttendanceRatio,
      courses: lines,
      totals: {
        sessionsHeld: lines.reduce((sum, l) => sum + l.sessionsHeld, 0),
        tally: tally(total),
        studentsBelowThreshold: lines.reduce(
          (sum, l) => sum + l.studentsBelowThreshold,
          0,
        ),
      },
    };
  }

  private async minAttendanceRatio(institutionId: string): Promise<number> {
    return (await this.policies.institutionPolicy(institutionId))
      .minAttendanceRatio;
  }
}

function setNew(map: Map<string, StatusCounts>, key: string): StatusCounts {
  const counts: StatusCounts = {};
  map.set(key, counts);
  return counts;
}

export function courseNotFound(courseId: string): DomainError {
  return DomainError.notFound('COURSE_NOT_FOUND', 'Course not found', {
    courseId,
  });
}

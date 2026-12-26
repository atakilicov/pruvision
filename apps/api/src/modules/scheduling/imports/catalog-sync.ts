import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { Clock } from '../../../shared/time/clock.js';
import { type AuditActor, AuditLog } from '../../audit/index.js';
import {
  CoursesRepository,
  type CourseWithInstructors,
} from '../courses/courses.repository.js';
import { EnrollmentsRepository } from '../enrollments/enrollments.repository.js';
import { SessionQueries } from '../sessions/infrastructure/session.queries.js';
import { TermsRepository } from '../terms/terms.repository.js';
import { TimetableRepository } from '../timetable/timetable.repository.js';

export interface SyncedTerm {
  id: string;
  name: string;
  startsOn: Date;
  endsOn: Date;
}

export interface SyncedCourse {
  id: string;
  termId: string;
  code: string;
  title: string;
  department: string | null;
  instructorUserIds: string[];
  archived: boolean;
}

export interface SyncedCourseData {
  title: string;
  department?: string;
  /** The whole set: instructors not listed are removed. */
  instructorUserIds: string[];
}

/**
 * Courses and enrolments as a student information system dictates them
 * (sis-integration §7). Unlike `CatalogImport`, which only adds, this replaces
 * instructors and withdraws students; the `sis` module is its only caller and
 * uses it for linked courses only. Callers pass the institution explicitly
 * because a run has no request.
 */
@Injectable()
export class CatalogSync {
  constructor(
    private readonly terms: TermsRepository,
    private readonly courses: CoursesRepository,
    private readonly enrollments: EnrollmentsRepository,
    private readonly timetable: TimetableRepository,
    private readonly sessions: SessionQueries,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
  ) {}

  listTerms(institutionId: string): Promise<SyncedTerm[]> {
    return this.terms.list(institutionId);
  }

  /** The term's active courses. */
  async coursesOfTerm(
    institutionId: string,
    termId: string,
  ): Promise<SyncedCourse[]> {
    return (await this.courses.findByTerm(institutionId, termId)).map(toSynced);
  }

  /** Courses by ID, archived ones included; unknown IDs are absent. */
  async findCourses(
    institutionId: string,
    ids: string[],
  ): Promise<Map<string, SyncedCourse>> {
    if (ids.length === 0) return new Map();
    const rows = await this.courses.findByIds(institutionId, [...new Set(ids)]);
    return new Map(rows.map((row) => [row.id, toSynced(row)]));
  }

  /** `COURSE_CODE_TAKEN` when the term has the code already, also on an archived course. */
  @Transactional()
  async createCourse(
    institutionId: string,
    actor: AuditActor,
    course: SyncedCourseData & { termId: string; code: string },
  ): Promise<SyncedCourse> {
    let created: CourseWithInstructors;
    try {
      created = await this.courses.create(institutionId, course.termId, {
        code: course.code,
        title: course.title,
        department: course.department,
      });
    } catch (error) {
      throw isUniqueViolation(error)
        ? DomainError.conflict(
            'COURSE_CODE_TAKEN',
            'A course with this code already exists in the term',
            { code: course.code },
          )
        : error;
    }
    await this.setInstructors(institutionId, actor, created, [
      ...new Set(course.instructorUserIds),
    ]);
    return {
      ...toSynced(created),
      instructorUserIds: course.instructorUserIds,
    };
  }

  /** True when something changed. */
  @Transactional()
  async updateCourse(
    institutionId: string,
    actor: AuditActor,
    courseId: string,
    data: SyncedCourseData,
  ): Promise<boolean> {
    const course = await this.courses.findById(institutionId, courseId);
    if (!course) {
      throw DomainError.notFound('COURSE_NOT_FOUND', 'Course not found', {
        id: courseId,
      });
    }
    const change = {
      ...(data.title !== course.title && { title: data.title }),
      ...(data.department !== undefined &&
        data.department !== course.department && {
          department: data.department,
        }),
    };
    const changed = Object.keys(change).length > 0;
    if (changed) await this.courses.update(institutionId, courseId, change);
    const replaced = await this.setInstructors(institutionId, actor, course, [
      ...new Set(data.instructorUserIds),
    ]);
    return changed || replaced;
  }

  /** Timetable slots of the course that name somebody who is not one of its instructors. */
  async slotsWithOtherInstructor(
    institutionId: string,
    courseId: string,
    instructorUserIds: string[],
  ): Promise<number> {
    const slots = await this.timetable.listForCourse(institutionId, courseId);
    return slots.filter(
      (slot) =>
        slot.instructorUserId !== null &&
        !instructorUserIds.includes(slot.instructorUserId),
    ).length;
  }

  enrolledStudentIds(courseId: string): Promise<string[]> {
    return this.enrollments.enrolledStudentIds(courseId);
  }

  /** Enrols, or re-enrols a withdrawn student. False when already enrolled. */
  async enrol(
    institutionId: string,
    courseId: string,
    studentUserId: string,
  ): Promise<boolean> {
    if (await this.enrollments.isEnrolled(courseId, studentUserId))
      return false;
    await this.enrollments.enroll(institutionId, courseId, studentUserId);
    return true;
  }

  /** False when the student was not enrolled. */
  withdraw(courseId: string, studentUserId: string): Promise<boolean> {
    return this.enrollments.withdraw(courseId, studentUserId, this.clock.now());
  }

  /** True when the course has a session in any state, scheduled ones included. */
  async hasSessions(institutionId: string, courseId: string): Promise<boolean> {
    const counts = await this.sessions.stateCountsByCourse(institutionId, [
      courseId,
    ]);
    return counts.some((row) => row._count._all > 0);
  }

  @Transactional()
  async archiveCourse(
    institutionId: string,
    actor: AuditActor,
    courseId: string,
  ): Promise<void> {
    await this.courses.archive(institutionId, courseId, this.clock.now());
    await this.audit.record({
      institutionId,
      actor,
      action: 'COURSE_ARCHIVED',
      entityType: 'Course',
      entityId: courseId,
    });
  }

  private async setInstructors(
    institutionId: string,
    actor: AuditActor,
    course: CourseWithInstructors,
    userIds: string[],
  ): Promise<boolean> {
    const from = course.instructors.map((i) => i.userId).sort();
    const to = [...userIds].sort();
    if (from.length === to.length && from.every((id, i) => id === to[i])) {
      return false;
    }
    await this.courses.replaceInstructors(course.id, to);
    await this.audit.record({
      institutionId,
      actor,
      action: 'COURSE_INSTRUCTORS_CHANGED',
      entityType: 'Course',
      entityId: course.id,
      data: { from, to },
    });
    return true;
  }
}

function toSynced(course: CourseWithInstructors): SyncedCourse {
  return {
    id: course.id,
    termId: course.termId,
    code: course.code,
    title: course.title,
    department: course.department,
    instructorUserIds: course.instructors.map((i) => i.userId),
    archived: course.archivedAt !== null,
  };
}

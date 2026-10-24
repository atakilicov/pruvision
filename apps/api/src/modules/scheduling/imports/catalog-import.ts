import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { CoursesRepository } from '../courses/courses.repository.js';
import { EnrollmentsRepository } from '../enrollments/enrollments.repository.js';
import { RoomsRepository } from '../rooms/rooms.repository.js';
import { TermsRepository } from '../terms/terms.repository.js';

export type CatalogOutcome = 'CREATED' | 'UPDATED' | 'UNCHANGED';

export interface ImportedRoom {
  name: string;
  building?: string;
  capacity?: number;
}

export interface ImportedCourse {
  termId: string;
  code: string;
  title: string;
  department?: string;
  /** Added to the course's instructors; an import never removes one. */
  instructorUserIds: string[];
}

/** What an import validates against, keyed by `catalogKey`. */
export interface CatalogLookups {
  /** Term name → term ID. */
  terms: Map<string, string>;
  /** `termId|course code` → course ID. */
  courses: Map<string, string>;
}

/** Case-insensitive natural key. */
export function catalogKey(...parts: string[]): string {
  return parts.map((p) => p.trim().toLocaleLowerCase('tr')).join('|');
}

/**
 * UC-13 / SCN-06: rooms, courses and enrolments from an institutional import.
 * Rows are matched by natural keys (room name, term + course code), so
 * importing the same file twice changes nothing.
 */
@Injectable()
export class CatalogImport {
  constructor(
    private readonly terms: TermsRepository,
    private readonly rooms: RoomsRepository,
    private readonly courses: CoursesRepository,
    private readonly enrollments: EnrollmentsRepository,
  ) {}

  async lookups(institutionId: string): Promise<CatalogLookups> {
    const [terms, courses] = await Promise.all([
      this.terms.list(institutionId),
      this.courses.keys(institutionId),
    ]);
    return {
      terms: new Map(terms.map((t) => [catalogKey(t.name), t.id])),
      courses: new Map(
        courses.map((c) => [catalogKey(c.termId, c.code), c.id]),
      ),
    };
  }

  async upsertRoom(
    institutionId: string,
    room: ImportedRoom,
  ): Promise<CatalogOutcome> {
    const existing = await this.rooms.findByName(institutionId, room.name);
    if (!existing) {
      await this.rooms.create(institutionId, room);
      return 'CREATED';
    }
    const change = {
      ...(room.building !== undefined &&
        room.building !== existing.building && { building: room.building }),
      ...(room.capacity !== undefined &&
        room.capacity !== existing.capacity && { capacity: room.capacity }),
    };
    if (Object.keys(change).length === 0) return 'UNCHANGED';
    await this.rooms.update(institutionId, existing.id, change);
    return 'UPDATED';
  }

  @Transactional()
  async upsertCourse(
    institutionId: string,
    course: ImportedCourse,
  ): Promise<CatalogOutcome> {
    const existing = await this.courses.findByTermAndCode(
      institutionId,
      course.termId,
      course.code,
    );
    if (!existing) {
      const created = await this.courses.create(institutionId, course.termId, {
        code: course.code,
        title: course.title,
        department: course.department,
      });
      await this.courses.addInstructors(created.id, course.instructorUserIds);
      return 'CREATED';
    }
    const change = {
      ...(course.title !== existing.title && { title: course.title }),
      ...(course.department !== undefined &&
        course.department !== existing.department && {
          department: course.department,
        }),
    };
    const assigned = new Set(existing.instructors.map((i) => i.userId));
    const added = course.instructorUserIds.filter((id) => !assigned.has(id));
    if (Object.keys(change).length === 0 && added.length === 0) {
      return 'UNCHANGED';
    }
    if (Object.keys(change).length > 0) {
      await this.courses.update(institutionId, existing.id, change);
    }
    await this.courses.addInstructors(existing.id, added);
    return 'UPDATED';
  }

  /** Enrols, or re-enrols a withdrawn student. */
  async enrol(
    institutionId: string,
    courseId: string,
    studentUserId: string,
  ): Promise<CatalogOutcome> {
    const existing = await this.enrollments.find(courseId, studentUserId);
    if (existing?.status === 'ENROLLED') return 'UNCHANGED';
    await this.enrollments.enroll(institutionId, courseId, studentUserId);
    return existing ? 'UPDATED' : 'CREATED';
  }
}

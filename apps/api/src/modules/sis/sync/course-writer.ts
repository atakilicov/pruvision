import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { SisSectionLink } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import type { AuditActor } from '../../audit/index.js';
import { CatalogSync, type SyncedCourse } from '../../scheduling/index.js';
import type { SisSection } from '../client/sis-client.js';
import { courseCodeFor } from '../domain/section-key.js';
import { courseTitle, listedStudents } from '../domain/sync-plan.js';
import { SisRepository } from '../repositories/sis.repository.js';
import type { SyncReport } from './sync-report.js';

/** Sections taught as one course, and where that course comes from. */
export interface CourseGroup {
  termLinkId: string;
  termId: string;
  sections: SisSection[];
  /** The course the sections are linked to already. */
  courseId?: string;
  /** An existing, unlinked course with the section's code: taken over instead of duplicated. */
  adopt?: SyncedCourse;
}

/** People of the run, resolved to PRUVISION users. */
export interface ResolvedPeople {
  /** Normalised instructor e-mail → user. */
  instructors: Map<string, string>;
  /** Student number → user. */
  students: Map<string, string>;
}

/** Writes one course of a run: the course, its links, its instructors and its enrolments (§7.3–7.4). */
@Injectable()
export class CourseWriter {
  constructor(
    private readonly repository: SisRepository,
    private readonly catalog: CatalogSync,
  ) {}

  /** One transaction per course (§7.6): a failure leaves the other courses of the run in place. */
  @Transactional()
  async write(
    institutionId: string,
    actor: AuditActor,
    group: CourseGroup,
    people: ResolvedPeople,
    locale: 'TR' | 'EN',
    report: SyncReport,
  ): Promise<void> {
    const sections = [...group.sections].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    const first = sections[0];
    const data = {
      title: courseTitle(first, locale),
      department: first.deptCode ?? undefined,
      instructorUserIds: [
        ...new Set(
          sections.flatMap((s) => {
            const id =
              s.instructor &&
              people.instructors.get(s.instructor.email.trim().toLowerCase());
            return id ? [id] : [];
          }),
        ),
      ],
    };

    let courseId: string;
    if (group.courseId) {
      const course = (
        await this.catalog.findCourses(institutionId, [group.courseId])
      ).get(group.courseId);
      if (!course || course.archived) {
        report.issue('COURSE_ARCHIVED', first.key);
        return;
      }
      courseId = course.id;
      if (
        await this.catalog.updateCourse(institutionId, actor, courseId, data)
      ) {
        report.counts.coursesUpdated++;
      }
    } else if (group.adopt) {
      courseId = group.adopt.id;
      await this.catalog.updateCourse(institutionId, actor, courseId, data);
      await this.link(institutionId, group, courseId, false);
      report.counts.coursesLinked++;
    } else {
      const code = courseCodeFor(first);
      try {
        courseId = (
          await this.catalog.createCourse(institutionId, actor, {
            ...data,
            termId: group.termId,
            code,
          })
        ).id;
      } catch (error) {
        // The code is held by an archived course, or by a course linked to another section.
        if (
          error instanceof DomainError &&
          error.code === 'COURSE_CODE_TAKEN'
        ) {
          report.issue('COURSE_CODE_TAKEN', `${first.key} → ${code}`);
          return;
        }
        throw error;
      }
      await this.link(institutionId, group, courseId, true);
      report.counts.coursesCreated++;
    }

    const stale = await this.catalog.slotsWithOtherInstructor(
      institutionId,
      courseId,
      data.instructorUserIds,
    );
    if (stale > 0) report.issue('SLOT_INSTRUCTOR_OUTDATED', first.key);

    await this.writeEnrolments(
      institutionId,
      courseId,
      sections,
      people,
      report,
    );
  }

  /** A section the SIS no longer lists (§7.3). */
  @Transactional()
  async removeSection(
    institutionId: string,
    actor: AuditActor,
    link: SisSectionLink,
    report: SyncReport,
  ): Promise<void> {
    for (const row of await this.repository.enrolmentsOfCourse(link.courseId)) {
      if (!row.active || row.sectionKey !== link.sectionKey) continue;
      if (await this.catalog.withdraw(link.courseId, row.studentUserId)) {
        report.counts.withdrawn++;
      }
      await this.repository.deactivateEnrolment(row.id);
    }
    await this.repository.deleteSectionLink(link.id);
    report.counts.sectionsRemoved++;
    if (await this.repository.isLinkedCourse(institutionId, link.courseId))
      return;
    if (
      link.createdBySync &&
      !(await this.catalog.hasSessions(institutionId, link.courseId))
    ) {
      await this.catalog.archiveCourse(institutionId, actor, link.courseId);
      report.counts.coursesArchived++;
    } else {
      report.issue('SECTION_REMOVED_COURSE_KEPT', link.sectionKey);
    }
  }

  private async link(
    institutionId: string,
    group: CourseGroup,
    courseId: string,
    createdBySync: boolean,
  ): Promise<void> {
    for (const section of group.sections) {
      await this.repository.createSectionLink({
        institutionId,
        termLinkId: group.termLinkId,
        sectionKey: section.key,
        courseId,
        createdBySync,
      });
    }
  }

  /**
   * Enrols the listed students and withdraws those the last run enrolled and
   * the SIS no longer lists. Students enrolled by hand are left alone.
   */
  private async writeEnrolments(
    institutionId: string,
    courseId: string,
    sections: SisSection[],
    people: ResolvedPeople,
    report: SyncReport,
  ): Promise<void> {
    const listed = listedStudents(sections);
    const known = new Map(
      (await this.repository.enrolmentsOfCourse(courseId)).map((row) => [
        row.studentUserId,
        row,
      ]),
    );
    const enrolled = new Set(await this.catalog.enrolledStudentIds(courseId));
    const listedUsers = new Set<string>();
    for (const [studentNo, sectionKey] of listed) {
      const studentUserId = people.students.get(studentNo);
      if (!studentUserId) continue;
      listedUsers.add(studentUserId);
      if (!enrolled.has(studentUserId)) {
        await this.catalog.enrol(institutionId, courseId, studentUserId);
        report.counts.enrolled++;
      }
      const row = known.get(studentUserId);
      if (
        !row?.active ||
        row.sectionKey !== sectionKey ||
        row.studentNo !== studentNo
      ) {
        await this.repository.saveEnrolment({
          institutionId,
          courseId,
          studentUserId,
          sectionKey,
          studentNo,
        });
      }
    }
    for (const row of known.values()) {
      if (!row.active || listedUsers.has(row.studentUserId)) continue;
      // A listed student who could not be resolved this time (see the run's issues) stays enrolled.
      if (listed.has(row.studentNo)) continue;
      if (await this.catalog.withdraw(courseId, row.studentUserId)) {
        report.counts.withdrawn++;
      }
      await this.repository.deactivateEnrolment(row.id);
    }
  }
}

import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { SisSectionLink } from '../../generated/prisma/client.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { AuditLog } from '../audit/index.js';
import { CatalogSync, type SyncedCourse } from '../scheduling/index.js';
import { parseSectionKey } from './domain/section-key.js';
import { SisRepository } from './repositories/sis.repository.js';

export interface SectionView {
  link: SisSectionLink;
  termId: string;
  course: SyncedCourse | undefined;
  /** Students the last run enrolled from this section. */
  students: number;
}

/** Which course each SIS section is taught as (sis-integration §2). */
@Injectable()
export class SectionsService {
  constructor(
    private readonly repository: SisRepository,
    private readonly catalog: CatalogSync,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
  ) {}

  async list(termId?: string): Promise<SectionView[]> {
    const institutionId = this.tenant.institutionId;
    const termLinks = await this.repository.termLinks(institutionId);
    const termOf = new Map(termLinks.map((l) => [l.id, l.termId]));
    const termLink = termId && termLinks.find((l) => l.termId === termId);
    if (termId && !termLink) return [];
    const links = await this.repository.sectionLinks(
      institutionId,
      termLink ? { termLinkId: termLink.id } : {},
    );
    const [courses, counts] = await Promise.all([
      this.catalog.findCourses(
        institutionId,
        links.map((l) => l.courseId),
      ),
      this.repository.activeEnrolmentCounts(institutionId),
    ]);
    return links.map((link) => ({
      link,
      termId: termOf.get(link.termLinkId) ?? '',
      course: courses.get(link.courseId),
      students: counts.get(link.sectionKey) ?? 0,
    }));
  }

  /** Sections taught together become one course: the course of the first key. */
  async merge(sectionKeys: string[]): Promise<SectionView[]> {
    const keys = [...new Set(sectionKeys)].sort();
    const links = await this.repository.sectionLinks(
      this.tenant.institutionId,
      {
        sectionKeys: keys,
      },
    );
    const target = links.find((l) => l.sectionKey === keys[0]);
    if (keys.length < 2 || links.length !== keys.length || !target) {
      throw DomainError.invalid(
        'SIS_SECTION_NOT_LINKED',
        'Merge needs at least two sections that a synchronisation has linked',
      );
    }
    return this.assign(keys, target.courseId);
  }

  /**
   * Teaches the sections as `courseId`: takes over a course made by hand,
   * merges sections, or follows a section the SIS renumbered. Students move
   * at the next synchronisation.
   */
  @Transactional()
  async assign(
    sectionKeys: string[],
    courseId: string,
  ): Promise<SectionView[]> {
    const institutionId = this.tenant.institutionId;
    const actor = { type: 'USER', userId: this.tenant.user.userId } as const;
    const target = (
      await this.catalog.findCourses(institutionId, [courseId])
    ).get(courseId);
    if (!target || target.archived) {
      throw DomainError.notFound('COURSE_NOT_FOUND', 'Course not found', {
        id: courseId,
      });
    }
    const termLinks = await this.repository.termLinks(institutionId);
    const targetLinks = await this.repository.sectionLinks(institutionId, {
      courseId,
    });
    // A course made by hand is never archived by a run, whatever is linked to it later.
    const createdBySync =
      targetLinks.length > 0 && targetLinks.every((l) => l.createdBySync);
    const keys = [...new Set(sectionKeys)];
    const existing = new Map(
      (
        await this.repository.sectionLinks(institutionId, { sectionKeys: keys })
      ).map((l) => [l.sectionKey, l]),
    );
    for (const key of keys) {
      const ref = parseSectionKey(key);
      const termLink =
        ref &&
        termLinks.find(
          (l) => l.sisYear === ref.year && l.sisSemester === ref.semester,
        );
      if (!termLink) {
        throw DomainError.invalid(
          'SIS_TERM_NOT_LINKED',
          'The section belongs to a term that is not linked',
          { sectionKey: key },
        );
      }
      if (termLink.termId !== target.termId) {
        throw DomainError.invalid(
          'COURSE_TERM_MISMATCH',
          'The course is in another term than the section',
          { sectionKey: key },
        );
      }
      const link = existing.get(key);
      if (!link) {
        await this.repository.createSectionLink({
          institutionId,
          termLinkId: termLink.id,
          sectionKey: key,
          courseId,
          createdBySync,
        });
        continue;
      }
      if (link.courseId === courseId) continue;
      // Attendance already taken for the old course would stay behind under it.
      if (await this.catalog.hasSessions(institutionId, link.courseId)) {
        throw DomainError.conflict(
          'COURSE_HAS_SESSIONS',
          'The section is taught as a course that already has sessions',
          { sectionKey: key },
        );
      }
      for (const row of await this.repository.enrolmentsOfCourse(
        link.courseId,
      )) {
        if (row.sectionKey === key && row.active) {
          await this.catalog.withdraw(link.courseId, row.studentUserId);
        }
      }
      await this.repository.deleteEnrolments(link.courseId, key);
      await this.repository.moveSectionLink(link.id, courseId, createdBySync);
      if (
        link.createdBySync &&
        !(await this.repository.isLinkedCourse(institutionId, link.courseId))
      ) {
        await this.catalog.archiveCourse(institutionId, actor, link.courseId);
      }
    }
    await this.audit.record({
      institutionId,
      actor,
      action: 'SIS_SECTIONS_ASSIGNED',
      entityType: 'Course',
      entityId: courseId,
      data: { sectionKeys: keys },
    });
    return (await this.list(target.termId)).filter(
      (view) => view.link.courseId === courseId,
    );
  }
}

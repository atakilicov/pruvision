import { Injectable } from '@nestjs/common';
import type { SisConnection } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import type { AuditActor } from '../../audit/index.js';
import { MemberImport, normaliseEmail } from '../../identity/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { CatalogSync } from '../../scheduling/index.js';
import type { SisSection } from '../client/sis-client.js';
import { Connections } from '../connections.js';
import { isEmail, studentEmail } from '../domain/email-template.js';
import { courseCodeFor } from '../domain/section-key.js';
import {
  countWithdrawals,
  listedStudents,
  needsConfirmation,
} from '../domain/sync-plan.js';
import { SisRepository } from '../repositories/sis.repository.js';
import {
  type CourseGroup,
  CourseWriter,
  type ResolvedPeople,
} from './course-writer.js';
import { SyncReport } from './sync-report.js';

export interface SyncOutcome {
  status: 'COMPLETED' | 'NEEDS_CONFIRMATION';
  report: SyncReport;
}

/**
 * One synchronisation of an institution with its SIS (sis-integration §7):
 * reads every linked term completely, then writes people, courses and
 * enrolments. Runs outside a request, so the institution is explicit.
 */
@Injectable()
export class SisSync {
  constructor(
    private readonly repository: SisRepository,
    private readonly connections: Connections,
    private readonly institutions: InstitutionDirectory,
    private readonly members: MemberImport,
    private readonly catalog: CatalogSync,
    private readonly writer: CourseWriter,
  ) {}

  /** `confirmed` skips the mass-removal guard (§7.5). Throws `SisError` when the SIS cannot be read. */
  async run(
    connection: SisConnection,
    actor: AuditActor,
    confirmed: boolean,
  ): Promise<SyncOutcome> {
    const institutionId = connection.institutionId;
    const report = new SyncReport();
    const termLinks = await this.repository.termLinks(institutionId);
    if (termLinks.length === 0) {
      report.issue('NO_LINKED_TERMS', '-');
      return { status: 'COMPLETED', report };
    }

    // 1. Read everything before writing anything, so a failed page changes nothing.
    const listed: {
      termLinkId: string;
      termId: string;
      sections: SisSection[];
    }[] = [];
    for (const link of termLinks) {
      const sections = await this.connections.call(
        connection,
        (client, credentials) =>
          client.sections(credentials, link.sisYear, link.sisSemester),
      );
      listed.push({ termLinkId: link.id, termId: link.termId, sections });
      report.counts.sections += sections.length;
    }

    // 2. Which course each section is taught as.
    const links = await this.repository.sectionLinks(institutionId);
    const linkByKey = new Map(links.map((l) => [l.sectionKey, l]));
    const linkedCourseIds = new Set(links.map((l) => l.courseId));
    const groups = new Map<string, CourseGroup>();
    for (const term of listed) {
      const byCode = new Map(
        (await this.catalog.coursesOfTerm(institutionId, term.termId))
          .filter((course) => !linkedCourseIds.has(course.id))
          .map((course) => [course.code.toLowerCase(), course]),
      );
      const sectionsOfCode = new Map<string, number>();
      for (const s of term.sections) {
        sectionsOfCode.set(
          s.courseCode,
          (sectionsOfCode.get(s.courseCode) ?? 0) + 1,
        );
      }
      for (const section of term.sections) {
        const link = linkByKey.get(section.key);
        if (link) {
          const group = groups.get(link.courseId) ?? {
            termLinkId: term.termLinkId,
            termId: term.termId,
            courseId: link.courseId,
            sections: [],
          };
          group.sections.push(section);
          groups.set(link.courseId, group);
          continue;
        }
        // A course the admin made by hand before linking: `COMP4902-01`, or the
        // bare `COMP4902` when the SIS course has this one section only.
        const adopt =
          byCode.get(courseCodeFor(section).toLowerCase()) ??
          (sectionsOfCode.get(section.courseCode) === 1
            ? byCode.get(section.courseCode.toLowerCase())
            : undefined);
        groups.set(section.key, {
          termLinkId: term.termLinkId,
          termId: term.termId,
          sections: [section],
          adopt,
        });
      }
    }

    // 3. Mass-removal guard, before the first write.
    const current = await this.repository.activeEnrolments(institutionId);
    const listedByCourse = new Map<string, Map<string, string>>();
    for (const group of groups.values()) {
      if (group.courseId) {
        listedByCourse.set(group.courseId, listedStudents(group.sections));
      }
    }
    const withdrawals = countWithdrawals(current, listedByCourse);
    if (!confirmed && needsConfirmation(withdrawals, current.length)) {
      report.counts.wouldWithdraw = withdrawals;
      report.counts.linkedEnrolments = current.length;
      return { status: 'NEEDS_CONFIRMATION', report };
    }

    // 4. People, 5. courses and enrolments, 6. sections that disappeared.
    const institution = await this.institutions.findById(institutionId);
    const people = await this.resolvePeople(
      connection,
      actor,
      [...groups.values()].flatMap((g) => g.sections),
      report,
    );
    for (const group of groups.values()) {
      try {
        await this.writer.write(
          institutionId,
          actor,
          group,
          people,
          institution?.defaultLocale ?? 'TR',
          report,
        );
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        report.issue(error.code, group.sections[0].key);
      }
    }
    const seen = new Set(listed.flatMap((t) => t.sections.map((s) => s.key)));
    for (const link of links) {
      if (!seen.has(link.sectionKey)) {
        await this.writer.removeSection(institutionId, actor, link, report);
      }
    }
    return { status: 'COMPLETED', report };
  }

  /**
   * Makes sure every listed instructor and student is a member, and returns
   * their user IDs. People who cannot be matched safely are left out with an issue.
   */
  private async resolvePeople(
    connection: SisConnection,
    actor: AuditActor,
    sections: SisSection[],
    report: SyncReport,
  ): Promise<ResolvedPeople> {
    const institutionId = connection.institutionId;
    const notify = connection.inviteNewMembers;
    const upsert = async (
      subject: string,
      member: Parameters<MemberImport['upsert']>[2],
    ): Promise<void> => {
      try {
        const outcome = await this.members.upsert(
          institutionId,
          actor,
          member,
          {
            notify,
          },
        );
        if (outcome === 'CREATED') report.counts.membersCreated++;
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        report.issue(error.code, subject);
      }
    };

    const instructorNames = new Map<string, string>();
    for (const section of sections) {
      if (!section.instructor) continue;
      const email = normaliseEmail(section.instructor.email);
      if (isEmail(email))
        instructorNames.set(email, section.instructor.fullName);
      else report.issue('INSTRUCTOR_EMAIL_INVALID', section.key);
    }
    const instructorEmails = [...instructorNames.keys()];
    let byEmail = await this.members.resolveEmails(
      institutionId,
      instructorEmails,
    );
    for (const [email, fullName] of instructorNames) {
      if (byEmail.get(email)?.roles.includes('INSTRUCTOR')) continue;
      await upsert(email, { email, fullName, roles: ['INSTRUCTOR'] });
    }
    byEmail = await this.members.resolveEmails(institutionId, instructorEmails);
    const instructors = new Map<string, string>();
    for (const email of instructorEmails) {
      const member = byEmail.get(email);
      if (!member) continue;
      if (member.status === 'INACTIVE') report.issue('MEMBER_INACTIVE', email);
      else instructors.set(email, member.userId);
    }

    // Students: by number first; the template address only for people PRUVISION does not know yet.
    const template = connection.studentEmailTemplate;
    const studentNames = new Map<string, string>();
    for (const section of sections) {
      for (const student of section.students) {
        if (student.status !== 'DROPPED') {
          studentNames.set(student.studentNo, student.fullName);
        }
      }
    }
    const numbers = [...studentNames.keys()];
    let byNumber = await this.members.resolveMemberNumbers(
      institutionId,
      numbers,
    );
    const unknown = numbers.filter((no) => !byNumber.has(no));
    const byTemplate = await this.members.resolveEmails(
      institutionId,
      unknown.map((no) => studentEmail(template, no)),
    );
    for (const [studentNo, fullName] of studentNames) {
      const member = byNumber.get(studentNo);
      if (member) {
        if (!member.roles.includes('STUDENT')) {
          await upsert(studentNo, {
            email: member.email,
            fullName,
            roles: ['STUDENT'],
          });
        }
        continue;
      }
      const email = normaliseEmail(studentEmail(template, studentNo));
      if (!isEmail(email)) {
        report.issue('STUDENT_NO_INVALID', studentNo);
        continue;
      }
      const other = byTemplate.get(email)?.memberNumber;
      if (other && other !== studentNo) {
        // The address belongs to a member with another number: not the same person for sure.
        report.issue('MEMBER_NUMBER_MISMATCH', studentNo);
        continue;
      }
      await upsert(studentNo, {
        email,
        fullName,
        roles: ['STUDENT'],
        memberNumber: studentNo,
      });
    }
    byNumber = await this.members.resolveMemberNumbers(institutionId, numbers);
    const students = new Map<string, string>();
    for (const studentNo of numbers) {
      const member = byNumber.get(studentNo);
      if (!member) continue;
      if (member.status === 'INACTIVE')
        report.issue('MEMBER_INACTIVE', studentNo);
      else students.set(studentNo, member.userId);
    }
    return { instructors, students };
  }
}

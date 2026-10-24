import { Injectable } from '@nestjs/common';
import { MemberImport, type ResolvedMember } from '../../identity/index.js';
import {
  CatalogImport,
  catalogKey,
  type ImportedCourse,
  type ImportedRoom,
} from '../../scheduling/index.js';
import type { ImportEntityType } from '../domain/import-fields.js';
import {
  type CourseRow,
  type EnrollmentRow,
  type ParsedRow,
  type RowError,
  type UserRow,
} from '../domain/row-rules.js';

/** What the commit step needs, with names already resolved to IDs. */
export type CommitPayload =
  | { entity: 'USERS'; member: UserRow }
  | { entity: 'ROOMS'; room: ImportedRoom }
  | { entity: 'COURSES'; course: ImportedCourse }
  | { entity: 'ENROLLMENTS'; courseId: string; studentUserId: string };

/**
 * UC-13 step 4: checks parsed rows against the institution's data (terms,
 * courses, members) through the owning modules, and resolves names to IDs.
 */
@Injectable()
export class RowResolver {
  constructor(
    private readonly members: MemberImport,
    private readonly catalog: CatalogImport,
  ) {}

  async resolveAll(
    institutionId: string,
    entity: ImportEntityType,
    rows: ParsedRow[],
  ): Promise<{ payload: CommitPayload | null; errors: RowError[] }[]> {
    const lookups =
      entity === 'COURSES' || entity === 'ENROLLMENTS'
        ? await this.catalog.lookups(institutionId)
        : null;
    const emails = rows.flatMap((r) =>
      entity === 'COURSES'
        ? (r as CourseRow).instructorEmails
        : entity === 'ENROLLMENTS' && (r as EnrollmentRow).studentEmail
          ? [(r as EnrollmentRow).studentEmail!]
          : [],
    );
    const numbers = rows.flatMap((r) =>
      entity === 'ENROLLMENTS' && (r as EnrollmentRow).studentNumber
        ? [(r as EnrollmentRow).studentNumber!]
        : [],
    );
    const [byEmail, byNumber] = await Promise.all([
      this.members.resolveEmails(institutionId, emails),
      this.members.resolveMemberNumbers(institutionId, numbers),
    ]);

    return rows.map((row) => {
      const errors: RowError[] = [];
      switch (entity) {
        case 'USERS':
          return { payload: { entity, member: row as UserRow }, errors };
        case 'ROOMS':
          return { payload: { entity, room: row as ImportedRoom }, errors };
        case 'COURSES': {
          const r = row as CourseRow;
          const termId = lookups!.terms.get(catalogKey(r.term));
          if (!termId) errors.push({ field: 'term', code: 'TERM_NOT_FOUND' });
          const instructorUserIds: string[] = [];
          for (const email of r.instructorEmails) {
            const member = byEmail.get(email);
            if (!usable(member, 'INSTRUCTOR')) {
              errors.push({
                field: 'instructorEmails',
                code: 'INSTRUCTOR_NOT_FOUND',
              });
            } else instructorUserIds.push(member!.userId);
          }
          if (errors.length > 0) return { payload: null, errors };
          return {
            payload: {
              entity,
              course: {
                termId: termId!,
                code: r.code,
                title: r.title,
                department: r.department,
                instructorUserIds,
              },
            },
            errors,
          };
        }
        case 'ENROLLMENTS': {
          const r = row as EnrollmentRow;
          const termId = lookups!.terms.get(catalogKey(r.term));
          const courseId =
            termId && lookups!.courses.get(catalogKey(termId, r.courseCode));
          if (!termId) errors.push({ field: 'term', code: 'TERM_NOT_FOUND' });
          else if (!courseId) {
            errors.push({ field: 'courseCode', code: 'COURSE_NOT_FOUND' });
          }
          const byMail = r.studentEmail
            ? byEmail.get(r.studentEmail)
            : undefined;
          const byNo = r.studentNumber
            ? byNumber.get(r.studentNumber)
            : undefined;
          const student = byMail ?? byNo;
          if (byMail && byNo && byMail.userId !== byNo.userId) {
            errors.push({ field: 'studentNumber', code: 'STUDENT_MISMATCH' });
          } else if (!usable(student, 'STUDENT')) {
            errors.push({
              field: r.studentEmail ? 'studentEmail' : 'studentNumber',
              code: 'STUDENT_NOT_FOUND',
            });
          }
          if (errors.length > 0) return { payload: null, errors };
          return {
            payload: {
              entity,
              courseId: courseId!,
              studentUserId: student!.userId,
            },
            errors,
          };
        }
      }
    });
  }
}

/** Invited members count: an import often adds people and their enrolments together. */
function usable(
  member: ResolvedMember | undefined,
  role: 'STUDENT' | 'INSTRUCTOR',
): boolean {
  return (
    !!member && member.status !== 'INACTIVE' && member.roles.includes(role)
  );
}

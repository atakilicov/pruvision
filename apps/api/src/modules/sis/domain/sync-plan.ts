/** A run that would withdraw more than this share of the linked enrolments waits for the admin. */
export const MASS_REMOVAL_RATIO = 0.2;
/** Below this many withdrawals the guard stays quiet, so that small courses can change freely. */
export const MASS_REMOVAL_MIN = 10;

export interface ListedStudent {
  studentNo: string;
  status: 'ACTIVE' | 'GRADUATE' | 'DROPPED';
}

export interface ListedSection {
  key: string;
  students: ListedStudent[];
}

/**
 * Students of a course as the SIS lists them: student number → section key.
 * DROPPED students count as not enrolled. A student listed in two sections of
 * the same course belongs to the first one.
 */
export function listedStudents(sections: ListedSection[]): Map<string, string> {
  const listed = new Map<string, string>();
  for (const section of [...sections].sort((a, b) =>
    a.key.localeCompare(b.key),
  )) {
    for (const student of section.students) {
      if (student.status === 'DROPPED' || listed.has(student.studentNo))
        continue;
      listed.set(student.studentNo, section.key);
    }
  }
  return listed;
}

/** How many of the students the last run enrolled are no longer listed. */
export function countWithdrawals(
  current: { courseId: string; studentNo: string }[],
  listedByCourse: Map<string, Map<string, string>>,
): number {
  return current.filter(
    (row) => !listedByCourse.get(row.courseId)?.has(row.studentNo),
  ).length;
}

export function needsConfirmation(
  withdrawals: number,
  linked: number,
): boolean {
  return (
    withdrawals >= MASS_REMOVAL_MIN && withdrawals > linked * MASS_REMOVAL_RATIO
  );
}

/** Title in the institution's language, falling back to the other one and the code. */
export function courseTitle(
  section: { courseCode: string; nameEN: string | null; nameTR: string | null },
  locale: 'TR' | 'EN',
): string {
  const [first, second] =
    locale === 'TR'
      ? [section.nameTR, section.nameEN]
      : [section.nameEN, section.nameTR];
  return (first?.trim() || second?.trim() || section.courseCode).slice(0, 200);
}

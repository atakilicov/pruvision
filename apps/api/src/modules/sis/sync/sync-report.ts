/** Something a run could not do; shown to the admin with the run. */
export interface SyncIssue {
  /** e.g. `MEMBER_NUMBER_MISMATCH`, `COURSE_CODE_TAKEN`, `SECTION_REMOVED_COURSE_KEPT`. */
  code: string;
  /** What it is about: a section key, a student number, an e-mail, a course code. */
  subject: string;
}

export interface SyncCounts {
  sections: number;
  coursesCreated: number;
  /** Existing courses taken over for a section. */
  coursesLinked: number;
  coursesUpdated: number;
  coursesArchived: number;
  sectionsRemoved: number;
  membersCreated: number;
  enrolled: number;
  withdrawn: number;
  /** Total number of issues; the list itself is capped. */
  issues: number;
  /** Only on a run stopped by the mass-removal guard. */
  wouldWithdraw?: number;
  linkedEnrolments?: number;
}

const MAX_ISSUES = 200;

/** Collects what a run did. */
export class SyncReport {
  readonly counts: SyncCounts = {
    sections: 0,
    coursesCreated: 0,
    coursesLinked: 0,
    coursesUpdated: 0,
    coursesArchived: 0,
    sectionsRemoved: 0,
    membersCreated: 0,
    enrolled: 0,
    withdrawn: 0,
    issues: 0,
  };
  readonly issues: SyncIssue[] = [];

  issue(code: string, subject: string): void {
    this.counts.issues++;
    if (this.issues.length < MAX_ISSUES) {
      this.issues.push({ code, subject: subject.slice(0, 120) });
    }
  }
}

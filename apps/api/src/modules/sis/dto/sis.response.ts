import type {
  SisSyncRun,
  SisTermLink,
} from '../../../generated/prisma/client.js';
import type { ConnectionView, TermsView } from '../connection.service.js';
import type { PushView } from '../push/pushes.service.js';
import type { SectionView } from '../sections.service.js';

export class SisIssueResponse {
  /** e.g. `MEMBER_NUMBER_MISMATCH`, `COURSE_CODE_TAKEN`. */
  code: string;
  /** A section key, student number, e-mail or course code. */
  subject: string;
}

export class SisRunCountsResponse {
  sections: number;
  coursesCreated: number;
  coursesLinked: number;
  coursesUpdated: number;
  coursesArchived: number;
  sectionsRemoved: number;
  membersCreated: number;
  enrolled: number;
  withdrawn: number;
  issues: number;
  /** Only on a run that waits for confirmation. */
  wouldWithdraw?: number;
  linkedEnrolments?: number;
}

export class SisRunResponse {
  id: string;
  trigger: 'MANUAL' | 'SCHEDULED';
  status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'NEEDS_CONFIRMATION';
  startedAt: Date;
  finishedAt: Date | null;
  counts: SisRunCountsResponse | null;
  issues: SisIssueResponse[];
  /** Error code when FAILED. */
  error: string | null;

  static from(run: SisSyncRun): SisRunResponse {
    return {
      id: run.id,
      trigger: run.trigger,
      status: run.status,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      counts: (run.counts as unknown as SisRunCountsResponse | null) ?? null,
      issues: (run.issues as unknown as SisIssueResponse[] | null) ?? [],
      error: run.error,
    };
  }
}

export class SisPushCountsResponse {
  pending: number;
  failed: number;
  delivered: number;
}

export class SisConnectionResponse {
  /** False until a connection has been saved; the other fields are then defaults. */
  configured: boolean;
  provider: 'EDUMETRICS';
  baseUrl: string | null;
  /** First characters of the stored key; the key itself is never returned. */
  apiKeyPrefix: string | null;
  studentEmailTemplate: string | null;
  syncHourLocal: number;
  enabled: boolean;
  inviteNewMembers: boolean;
  lastCheckedAt: Date | null;
  /** Error code of the last call to the SIS; null when it succeeded. */
  lastError: string | null;
  pushes: SisPushCountsResponse;
  lastRun: SisRunResponse | null;

  static from(view: ConnectionView): SisConnectionResponse {
    const c = view.connection;
    return {
      configured: c !== null,
      provider: 'EDUMETRICS',
      baseUrl: c?.baseUrl ?? null,
      apiKeyPrefix: c?.apiKeyPrefix ?? null,
      studentEmailTemplate: c?.studentEmailTemplate ?? null,
      syncHourLocal: c?.syncHourLocal ?? 4,
      enabled: c?.enabled ?? false,
      inviteNewMembers: c?.inviteNewMembers ?? false,
      lastCheckedAt: c?.lastCheckedAt ?? null,
      lastError: c?.lastError ?? null,
      pushes: view.pushes,
      lastRun: view.lastRun && SisRunResponse.from(view.lastRun),
    };
  }
}

export class SisActiveTermResponse {
  year: number;
  semester: string;
}

export class SisTermResponse {
  year: number;
  semester: string;
  /** Null when the SIS could not be asked or no longer lists the term. */
  sectionCount: number | null;
  /** The PRUVISION term it is linked to. */
  termId: string | null;
  termName: string | null;
}

export class SisTermsResponse {
  /** Error code when the SIS could not be asked; the links are listed anyway. */
  error: string | null;
  /** The term the SIS calls current. */
  active: SisActiveTermResponse | null;
  items: SisTermResponse[];

  static from(view: TermsView): SisTermsResponse {
    return { error: view.error, active: view.active, items: view.items };
  }

  static fromLinks(links: SisTermLink[]): SisTermsResponse {
    return {
      error: null,
      active: null,
      items: links.map((l) => ({
        year: l.sisYear,
        semester: l.sisSemester,
        sectionCount: null,
        termId: l.termId,
        termName: null,
      })),
    };
  }
}

export class SisTestResponse {
  /** Null when the SIS answered with its terms. */
  error: string | null;
  message: string | null;
  active: SisActiveTermResponse | null;
  terms: SisTermResponse[];
}

export class SisSectionResponse {
  /** `{courseCode}|{semester}|{year}|{sectionId}` */
  sectionKey: string;
  termId: string;
  courseId: string;
  courseCode: string | null;
  courseTitle: string | null;
  courseArchived: boolean;
  /** False for a course that existed before it was linked. */
  createdBySync: boolean;
  /** Students the last run enrolled from this section. */
  students: number;

  static from(view: SectionView): SisSectionResponse {
    return {
      sectionKey: view.link.sectionKey,
      termId: view.termId,
      courseId: view.link.courseId,
      courseCode: view.course?.code ?? null,
      courseTitle: view.course?.title ?? null,
      courseArchived: view.course?.archived ?? false,
      createdBySync: view.link.createdBySync,
      students: view.students,
    };
  }
}

export class SisPushResponse {
  sessionId: string;
  courseId: string;
  courseCode: string | null;
  sessionStartsAt: Date | null;
  status: 'PENDING' | 'DELIVERED' | 'FAILED';
  revision: number;
  /** True while a change waits to be sent. */
  dirty: boolean;
  attempts: number;
  nextAttemptAt: Date;
  lastAttemptAt: Date | null;
  deliveredAt: Date | null;
  /** Records left out of the last snapshot (no SIS section, anonymised). */
  skippedRecords: number;
  lastError: string | null;

  static from(view: PushView): SisPushResponse {
    const { push } = view;
    return {
      sessionId: push.sessionId,
      courseId: push.courseId,
      courseCode: view.course?.code ?? null,
      sessionStartsAt: view.session?.startsAt ?? null,
      status: push.status,
      revision: push.revision,
      dirty: push.dirty,
      attempts: push.attempts,
      nextAttemptAt: push.nextAttemptAt,
      lastAttemptAt: push.lastAttemptAt,
      deliveredAt: push.deliveredAt,
      skippedRecords: push.skippedRecords,
      lastError: push.lastError,
    };
  }
}

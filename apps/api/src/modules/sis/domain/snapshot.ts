/** PRUVISION status → SIS status (sis-integration §5.2). Missing evidence is never an absence. */
export const SIS_STATUS = {
  VERIFIED: 'PRESENT',
  MANUALLY_APPROVED: 'PRESENT',
  REJECTED: 'ABSENT',
  REVIEW_REQUIRED: 'UNDER_REVIEW',
} as const;

export type PushedStatus = keyof typeof SIS_STATUS;

export interface SessionOutcome {
  studentUserId: string;
  status: PushedStatus | 'PENDING';
  decidedAt: Date | null;
  anonymised: boolean;
}

export interface StudentSection {
  sectionKey: string;
  studentNo: string;
}

export interface SnapshotInput {
  revision: number;
  state: 'ENDED' | 'CANCELLED';
  startsAt: Date;
  endsAt: Date;
  masterType: 'PHYSICAL' | 'MOBILE';
  roomName: string | null;
  /** Sections the session's course is linked to. */
  sectionKeys: string[];
  outcomes: SessionOutcome[];
  /** Student → the section the SIS lists them in. */
  sections: Map<string, StudentSection>;
}

export interface AttendanceSnapshot {
  revision: number;
  sectionKeys: string[];
  startsAt: string;
  endsAt: string;
  state: 'ENDED' | 'CANCELLED';
  masterType: 'PHYSICAL' | 'MOBILE';
  roomName: string | null;
  records: {
    studentNo: string;
    sectionKey: string;
    status: (typeof SIS_STATUS)[PushedStatus];
    pvStatus: PushedStatus;
    decidedAt?: string;
  }[];
}

export type SnapshotResult =
  | { ready: true; body: AttendanceSnapshot; skipped: number }
  /** A record is still PENDING: the evaluation has not run yet. */
  | { ready: false };

/**
 * The complete state of one session for the SIS (sis-integration §5.1).
 * Records without a SIS section (students added by hand) and anonymised
 * records are left out and counted.
 */
export function buildSnapshot(input: SnapshotInput): SnapshotResult {
  const base = {
    revision: input.revision,
    sectionKeys: [...input.sectionKeys].sort(),
    startsAt: iso(input.startsAt),
    endsAt: iso(input.endsAt),
    state: input.state,
    masterType: input.masterType,
    roomName: input.roomName?.slice(0, 100) ?? null,
  };
  if (input.state === 'CANCELLED') {
    return { ready: true, body: { ...base, records: [] }, skipped: 0 };
  }
  const keys = new Set(input.sectionKeys);
  const seen = new Set<string>();
  const records: AttendanceSnapshot['records'] = [];
  let skipped = 0;
  for (const outcome of input.outcomes) {
    if (outcome.anonymised) {
      skipped++;
      continue;
    }
    if (outcome.status === 'PENDING') return { ready: false };
    const section = input.sections.get(outcome.studentUserId);
    if (
      !section ||
      !keys.has(section.sectionKey) ||
      seen.has(section.studentNo)
    ) {
      skipped++;
      continue;
    }
    seen.add(section.studentNo);
    records.push({
      studentNo: section.studentNo,
      sectionKey: section.sectionKey,
      status: SIS_STATUS[outcome.status],
      pvStatus: outcome.status,
      ...(outcome.decidedAt && { decidedAt: iso(outcome.decidedAt) }),
    });
  }
  records.sort((a, b) => a.studentNo.localeCompare(b.studentNo));
  return { ready: true, body: { ...base, records }, skipped };
}

/** ISO 8601 in UTC, to the second. */
function iso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export type AttendanceStatus =
  'PENDING' | 'VERIFIED' | 'REVIEW_REQUIRED' | 'MANUALLY_APPROVED' | 'REJECTED';

export type StatusCounts = Partial<Record<AttendanceStatus, number>>;

export interface AttendanceTally {
  /** VERIFIED or MANUALLY_APPROVED. */
  attended: number;
  /** REJECTED after review. */
  absent: number;
  /** PENDING or REVIEW_REQUIRED: not decided yet, so neither present nor absent (NFR-R1). */
  open: number;
  /** attended / (attended + absent); null while nothing is decided. */
  ratio: number | null;
}

/**
 * The attendance ratio counts only decided records. Missing evidence never
 * counts as absence by itself: a record is absent only after a reviewer
 * rejected it (Fig. 11).
 */
export function tally(counts: StatusCounts): AttendanceTally {
  const attended = (counts.VERIFIED ?? 0) + (counts.MANUALLY_APPROVED ?? 0);
  const absent = counts.REJECTED ?? 0;
  const open = (counts.PENDING ?? 0) + (counts.REVIEW_REQUIRED ?? 0);
  const decided = attended + absent;
  return {
    attended,
    absent,
    open,
    ratio: decided === 0 ? null : attended / decided,
  };
}

/** UC-10 2a: highlighted in reports. */
export function isBelowThreshold(
  ratio: number | null,
  minAttendanceRatio: number,
): boolean {
  return ratio !== null && ratio < minAttendanceRatio;
}

export function addCounts(
  into: StatusCounts,
  more: StatusCounts,
): StatusCounts {
  for (const [status, count] of Object.entries(more) as [
    AttendanceStatus,
    number,
  ][]) {
    into[status] = (into[status] ?? 0) + count;
  }
  return into;
}

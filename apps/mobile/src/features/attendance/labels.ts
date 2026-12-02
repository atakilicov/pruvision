// Words for statuses. Every status has a label as well as a colour, so the
// meaning never relies on colour alone (S05). Nothing here says "absent":
// missing evidence is "In review" until a person decides.

import type { IconName, Tone } from '@/components/ui';
import type { ClassSession, RecordStatus } from '@/lib/api/queries';

export const RECORD_STATUS: Record<RecordStatus, { label: string; long: string; tone: Tone }> = {
  PENDING: { label: 'Pending', long: 'Pending', tone: 'orange' },
  VERIFIED: { label: 'Verified', long: 'Verified', tone: 'green' },
  REVIEW_REQUIRED: { label: 'In review', long: 'In review', tone: 'orange' },
  MANUALLY_APPROVED: { label: 'Approved', long: 'Manually approved', tone: 'blue' },
  REJECTED: { label: 'Rejected', long: 'Rejected', tone: 'red' },
};

export const SESSION_STATE: Record<ClassSession['state'], { label: string; tone: Tone }> = {
  SCHEDULED: { label: 'Scheduled', tone: 'gray' },
  ACTIVE: { label: 'Live', tone: 'green' },
  PAUSED: { label: 'Paused', tone: 'orange' },
  ENDED: { label: 'Ended', tone: 'gray' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
};

export const MASTER: Record<ClassSession['masterType'], { label: string; icon: IconName; tone: Tone }> = {
  PHYSICAL: { label: 'Physical Master', icon: 'radio-outline', tone: 'blue' },
  MOBILE: { label: 'Mobile Master', icon: 'person', tone: 'indigo' },
};

const SOURCES: Record<string, string> = {
  PHYSICAL_MASTER: 'Physical Master',
  MOBILE_MASTER: 'Mobile Master',
  BLE: 'Bluetooth',
  QR_CODE: 'QR code',
  NFC_TAG: 'NFC tag',
};

export function sourceLabel(source: string | null | undefined): string {
  return source ? (SOURCES[source] ?? source) : 'Evidence';
}

/** Why an evidence item did not count, in words a student understands. */
const REASONS: Record<string, string> = {
  OUTSIDE_WINDOW: 'It arrived outside the verification window.',
  TOO_OLD: 'It was older than 24 hours when it reached PRUVISION.',
  CLOCK_INVALID: "Your phone's clock seems to be wrong.",
  SESSION_NOT_FOUND: 'This session does not exist.',
  NOT_ENROLLED: 'You are not enrolled in this course.',
  SESSION_NOT_ACTIVE: 'The session has not started yet.',
  IDENTIFIER_INVALID: 'This code does not belong to this session.',
  WINDOW_CLOSED: 'The window of this code has already closed.',
  ADDITIONAL_EVIDENCE_DISABLED: 'Your instructor has not enabled additional evidence.',
  ADDITIONAL_EVIDENCE_ALREADY_USED: 'You already added evidence in this window.',
  DEVICE_NOT_BOUND: 'This phone is not linked to your account. Sign in again.',
  SOURCE_NOT_SUPPORTED: 'This kind of evidence is not supported yet.',
};

export function reasonText(reason: string | null | undefined): string {
  return (reason && REASONS[reason]) || 'It could not be used.';
}

export function courseLine(s: Pick<ClassSession, 'courseCode' | 'courseTitle'>) {
  return `${s.courseCode} ${s.courseTitle}`;
}

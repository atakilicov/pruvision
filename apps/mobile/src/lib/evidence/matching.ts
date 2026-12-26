// Pure rules of evidence capture: which sessions an observation belongs to,
// when to scan, and what each verification window shows the student.

import type { WindowState } from '@/components/ui/indicators';
import type { ClassSession } from '@/lib/api/queries';
import { TOKEN_PREFIX_BYTES, type TokenSighting } from '@/lib/ble/encoding';

const MINUTE = 60_000;

/** Scan from shortly before the start: a Physical Master session starts by itself at `startsAt`. */
export const SCAN_LEAD_MS = 2 * MINUTE;
export const SCAN_TAIL_MS = 2 * MINUTE;

type Timed = Pick<ClassSession, 'id' | 'state' | 'startsAt' | 'endsAt'> & {
  policy?: { toleranceMinutes: number } | null;
};

/** Within the lecture: from shortly before the start until the tolerance after the end. */
function inTime(s: Timed, at: number): boolean {
  const tolerance = (s.policy?.toleranceMinutes ?? 0) * MINUTE;
  return Date.parse(s.startsAt) - SCAN_LEAD_MS <= at && at <= Date.parse(s.endsAt) + Math.max(tolerance, SCAN_TAIL_MS);
}

/**
 * Sessions an observation at `at` may belong to. The server resolves the
 * window from the identifier and rejects a wrong session, so overlapping
 * sessions simply get one item each.
 */
export function sessionsAt<T extends Timed>(sessions: T[], at: number): T[] {
  return sessions.filter((s) => s.state !== 'CANCELLED' && s.state !== 'ENDED' && s.state !== 'PAUSED' && inTime(s, at));
}

/**
 * Paused sessions in progress. Nothing is queued for them, but the phone
 * keeps watching: the instructor resumes, and the remaining windows count.
 */
export function pausedAt<T extends Timed>(sessions: T[], at: number): T[] {
  return sessions.filter((s) => s.state === 'PAUSED' && inTime(s, at));
}

/** A session to wake up for (Android alarms): times in ms, `endsAt` with the tolerance. */
export type WakeUp = { id: string; title: string; startsAt: number; endsAt: number };

/** Upcoming sessions the phone must record, for the wake-up alarms. */
export function wakeUps(sessions: (Timed & Pick<ClassSession, 'courseCode' | 'courseTitle' | 'roomName'>)[], now: number): WakeUp[] {
  return sessions
    .filter((s) => s.state !== 'CANCELLED' && s.state !== 'ENDED')
    .map((s) => ({
      id: s.id,
      title: `${s.courseCode} ${s.courseTitle} · ${s.roomName}`,
      startsAt: Date.parse(s.startsAt),
      endsAt: Date.parse(s.endsAt) + Math.max((s.policy?.toleranceMinutes ?? 0) * MINUTE, SCAN_TAIL_MS),
    }))
    .filter((w) => w.endsAt > now)
    .sort((a, b) => a.startsAt - b.startsAt);
}

/**
 * Recording time: a session is in progress (also while paused, so the
 * background service is still there when it resumes) or starts within ten minutes.
 */
export function isRecordingTime(sessions: Timed[], now: number): boolean {
  return (
    sessionsAt(sessions, now).length > 0 ||
    pausedAt(sessions, now).length > 0 ||
    sessions.some((s) => s.state === 'SCHEDULED' && Date.parse(s.startsAt) - now > 0 && Date.parse(s.startsAt) - now <= 10 * MINUTE)
  );
}

/**
 * The schedule is read again every 20 s while a change of state is due: a
 * session about to be started by the server, or a paused one about to resume.
 */
export function awaitsStateChange(sessions: Timed[], now: number): boolean {
  return (
    pausedAt(sessions, now).length > 0 ||
    sessions.some((s) => s.state === 'SCHEDULED' && Date.parse(s.startsAt) - 5 * MINUTE <= now && now <= Date.parse(s.endsAt))
  );
}

/** Scanning runs only during sessions (M02 promises "during scheduled sessions only"). */
export function shouldScan(sessions: Timed[], now: number): boolean {
  return sessionsAt(sessions, now).length > 0;
}

/**
 * The RSSI as the API accepts it (-127 … 20 dBm, whole numbers). iOS reports
 * 127 when it has no reading; such a value is left out rather than sent.
 */
export function cleanRssi(rssi: number | null | undefined): number | undefined {
  return typeof rssi === 'number' && Number.isInteger(rssi) && rssi >= -127 && rssi <= 20 ? rssi : undefined;
}

/** The identifier to submit: all 16 bytes when a UUID carried them, else the 8-byte prefix. */
export function pickIdentifier(sightings: TokenSighting[]): string | null {
  const full = sightings.find((s) => s.token.length === 32);
  return (full ?? sightings[0])?.token ?? null;
}

/** One queued item per session and token; the prefix makes 8- and 16-byte sightings of one token equal. */
export function dedupeKey(sessionId: string, identifier: string): string {
  return `${sessionId}:${identifier.slice(0, TOKEN_PREFIX_BYTES * 2)}`;
}

/**
 * After an answered item, how long until the same token may be queued again;
 * `null` = never in this session. The item itself always leaves the queue.
 * - SESSION_NOT_ACTIVE: a Physical Master starts broadcasting on its own clock
 *   at `startsAt`, while the server's session clock may start the session a
 *   little later. The student was present, so the token counts once it starts.
 * - EXCLUDED: outside the window by the server's clock; one more try later.
 */
export function requeueAfter(outcome: { status: string; reason?: string | null }): number | null {
  if (outcome.status === 'REJECTED' && outcome.reason === 'SESSION_NOT_ACTIVE') return 15_000;
  if (outcome.status === 'EXCLUDED') return 60_000;
  return null;
}

/** Back-off for failed uploads: 5 s, 10 s, 20 s … up to 5 min. */
export function retryDelay(attempt: number): number {
  return Math.min(5 * 60_000, 5000 * 2 ** Math.max(0, attempt - 1));
}

export type LocalResult = {
  eventId: string;
  sessionId: string;
  source: string;
  status: 'ACCEPTED' | 'DUPLICATE' | 'EXCLUDED' | 'REJECTED';
  reason: string | null;
  windowIndex: number | null;
  observedAt: string;
};

export type ServerEvidence = { windowIndex: number; status: 'VALID' | 'EXCLUDED'; observedAt: string; source: string };

export type WindowView = {
  index: number;
  startsAt: string;
  endsAt: string;
  state: WindowState;
  /** Time of the first valid evidence in this window. */
  recordedAt: string | null;
  source: string | null;
};

export function windowViews(
  session: Pick<ClassSession, 'state' | 'windows'>,
  input: {
    validWindows?: number[];
    serverEvidence?: ServerEvidence[];
    local?: LocalResult[];
    pending?: { observedAt: string }[];
    now: number;
  },
): WindowView[] {
  const valid = new Set(input.validWindows ?? []);
  return session.windows.map((w) => {
    const start = Date.parse(w.startsAt);
    const end = Date.parse(w.endsAt);
    const server = input.serverEvidence
      ?.filter((e) => e.windowIndex === w.index && e.status === 'VALID')
      .sort((a, b) => a.observedAt.localeCompare(b.observedAt))[0];
    const local = input.local
      ?.filter((r) => r.windowIndex === w.index && (r.status === 'ACCEPTED' || r.status === 'DUPLICATE'))
      .sort((a, b) => a.observedAt.localeCompare(b.observedAt))[0];
    const sending = input.pending?.some((p) => {
      const t = Date.parse(p.observedAt);
      return t >= start && t < end;
    });

    let state: WindowState;
    if (valid.has(w.index) || server || local) state = 'ok';
    else if (sending) state = 'sending';
    else if (input.now < start) state = 'next';
    else if (input.now < end && session.state === 'ACTIVE') state = 'live';
    // Resuming extends the window in progress and moves later ones (api-design §7.3).
    else if (session.state === 'PAUSED' && input.now >= start && (input.now < end || w === session.windows.at(-1)))
      state = 'next';
    else state = 'miss';

    return {
      index: w.index,
      startsAt: w.startsAt,
      endsAt: w.endsAt,
      state,
      recordedAt: server?.observedAt ?? local?.observedAt ?? null,
      source: server?.source ?? local?.source ?? null,
    };
  });
}

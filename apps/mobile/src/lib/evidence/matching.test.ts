import {
  awaitsStateChange,
  cleanRssi,
  dedupeKey,
  isRecordingTime,
  pausedAt,
  pickIdentifier,
  requeueAfter,
  retryDelay,
  sessionsAt,
  shouldScan,
  wakeUps,
  windowViews,
} from './matching';

const at = (hhmm: string) => Date.parse(`2026-10-26T${hhmm}:00.000Z`);
const iso = (hhmm: string) => new Date(at(hhmm)).toISOString();

const session = {
  id: 's1',
  state: 'ACTIVE' as const,
  startsAt: iso('09:00'),
  endsAt: iso('09:40'),
  policy: { toleranceMinutes: 5 },
  windows: [
    { index: 1, startsAt: iso('09:00'), endsAt: iso('09:10') },
    { index: 2, startsAt: iso('09:10'), endsAt: iso('09:20') },
    { index: 3, startsAt: iso('09:20'), endsAt: iso('09:30') },
    { index: 4, startsAt: iso('09:30'), endsAt: iso('09:40') },
  ],
};

describe('sessionsAt', () => {
  it('covers the lecture from shortly before the start until the tolerance after the end', () => {
    expect(sessionsAt([session], at('08:57'))).toHaveLength(0);
    expect(sessionsAt([session], at('08:59'))).toHaveLength(1);
    expect(sessionsAt([session], at('09:44'))).toHaveLength(1);
    expect(sessionsAt([session], at('09:46'))).toHaveLength(0);
  });

  it('skips sessions that cannot take evidence', () => {
    for (const state of ['CANCELLED', 'ENDED', 'PAUSED'] as const) {
      expect(shouldScan([{ ...session, state }], at('09:15'))).toBe(false);
    }
    expect(shouldScan([{ ...session, state: 'SCHEDULED' }], at('09:00'))).toBe(true);
  });
});

describe('identifiers', () => {
  it('prefers the full token and dedupes it with its prefix', () => {
    const full = '3e95d5675d6e8680ceb4dcb9df39ef6d';
    const prefix = full.slice(0, 16);
    expect(
      pickIdentifier([
        { carrier: 'serviceData', token: prefix },
        { carrier: 'uuid', token: full },
      ]),
    ).toBe(full);
    expect(pickIdentifier([{ carrier: 'serviceData', token: prefix }])).toBe(prefix);
    expect(pickIdentifier([])).toBeNull();
    expect(dedupeKey('s1', full)).toBe(dedupeKey('s1', prefix));
  });

  it('sees a token again when the session had not started on the server yet', () => {
    expect(requeueAfter({ status: 'REJECTED', reason: 'SESSION_NOT_ACTIVE' })).toBe(15_000);
    expect(requeueAfter({ status: 'EXCLUDED', reason: 'OUTSIDE_WINDOW' })).toBe(60_000);
    expect(requeueAfter({ status: 'REJECTED', reason: 'IDENTIFIER_INVALID' })).toBeNull();
    expect(requeueAfter({ status: 'ACCEPTED' })).toBeNull();
  });

  it('backs off up to five minutes', () => {
    expect([1, 2, 3].map(retryDelay)).toEqual([5000, 10000, 20000]);
    expect(retryDelay(20)).toBe(300000);
  });
});

describe('windowViews', () => {
  it('combines server records, local results and the queue', () => {
    const views = windowViews(session, {
      validWindows: [1],
      local: [
        {
          eventId: 'e2',
          sessionId: 's1',
          source: 'BLE',
          status: 'ACCEPTED',
          reason: null,
          windowIndex: 2,
          observedAt: iso('09:12'),
        },
      ],
      pending: [{ observedAt: iso('09:21') }],
      now: at('09:25'),
    });
    expect(views.map((v) => v.state)).toEqual(['ok', 'ok', 'sending', 'next']);
    expect(views[1].recordedAt).toBe(iso('09:12'));
  });

  it('marks the current window live and passed windows without evidence as missing, never absent', () => {
    const views = windowViews(session, { now: at('09:25') });
    expect(views.map((v) => v.state)).toEqual(['miss', 'miss', 'live', 'next']);
    const paused = windowViews({ ...session, state: 'PAUSED' }, { now: at('09:25') });
    expect(paused.map((v) => v.state)).toEqual(['miss', 'miss', 'next', 'next']);
  });
});

describe('wake-ups (Android alarms)', () => {
  const lecture = { ...session, state: 'SCHEDULED' as const, courseCode: 'COMP4902', courseTitle: 'Graduation Project', roomName: 'B-204' };

  it('plans upcoming sessions with the tolerance after the end', () => {
    expect(wakeUps([lecture], at('08:00'))).toEqual([
      {
        id: 's1',
        title: 'COMP4902 Graduation Project · B-204',
        startsAt: at('09:00'),
        endsAt: at('09:45'),
      },
    ]);
  });

  it('skips cancelled, ended and finished sessions', () => {
    expect(wakeUps([{ ...lecture, state: 'CANCELLED' }], at('08:00'))).toEqual([]);
    expect(wakeUps([{ ...lecture, state: 'ENDED' }], at('08:00'))).toEqual([]);
    expect(wakeUps([lecture], at('09:46'))).toEqual([]);
  });

  it('counts the ten minutes before a session as recording time', () => {
    expect(isRecordingTime([lecture], at('08:49'))).toBe(false);
    expect(isRecordingTime([lecture], at('08:51'))).toBe(true);
    expect(isRecordingTime([{ ...lecture, state: 'ACTIVE' }], at('09:30'))).toBe(true);
    expect(isRecordingTime([{ ...lecture, state: 'ACTIVE' }], at('09:50'))).toBe(false);
  });

  it('keeps recording time through a pause, without taking evidence', () => {
    const paused = { ...lecture, state: 'PAUSED' as const };
    // The background service ends when recording time does; a pause must not end it.
    expect(isRecordingTime([paused], at('09:15'))).toBe(true);
    expect(isRecordingTime([paused], at('09:50'))).toBe(false);
    expect(pausedAt([paused], at('09:15'))).toHaveLength(1);
    expect(sessionsAt([paused], at('09:15'))).toHaveLength(0);
    expect(shouldScan([paused], at('09:15'))).toBe(false);
  });

  it('reads the schedule faster while a start or a resume is due', () => {
    expect(awaitsStateChange([lecture], at('08:50'))).toBe(false);
    expect(awaitsStateChange([lecture], at('08:56'))).toBe(true);
    expect(awaitsStateChange([{ ...lecture, state: 'PAUSED' }], at('09:15'))).toBe(true);
    expect(awaitsStateChange([{ ...lecture, state: 'ACTIVE' }], at('09:15'))).toBe(false);
    expect(awaitsStateChange([{ ...lecture, state: 'ENDED' }], at('09:15'))).toBe(false);
  });
});

describe('cleanRssi', () => {
  it('keeps readings the API accepts and leaves the others out', () => {
    expect(cleanRssi(-67)).toBe(-67);
    expect(cleanRssi(-127)).toBe(-127);
    expect(cleanRssi(20)).toBe(20);
    // iOS: 127 means "no reading".
    expect(cleanRssi(127)).toBeUndefined();
    expect(cleanRssi(-128)).toBeUndefined();
    expect(cleanRssi(-60.5)).toBeUndefined();
    expect(cleanRssi(null)).toBeUndefined();
    expect(cleanRssi(undefined)).toBeUndefined();
  });
});

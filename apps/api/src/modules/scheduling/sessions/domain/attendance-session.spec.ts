import {
  AttendanceSession,
  SessionPolicy,
  SessionProps,
} from './attendance-session.js';

const at = (time: string) => new Date(`2026-11-12T${time}:00.000Z`);
const policy: SessionPolicy = {
  policyVersionId: null,
  windowCount: 4,
  requiredCount: 3,
  toleranceMinutes: 5,
  additionalEvidenceAllowed: true,
};

function scheduled(overrides: Partial<SessionProps> = {}): AttendanceSession {
  return AttendanceSession.restore({
    id: 's1',
    institutionId: 'i1',
    courseId: 'c1',
    roomId: 'r1',
    instructorUserId: 'u1',
    startsAt: at('09:00'),
    endsAt: at('09:40'),
    state: 'SCHEDULED',
    masterType: 'PHYSICAL',
    operatorUserId: null,
    additionalEvidenceEnabled: false,
    planVersion: 1,
    policy: null,
    windows: [],
    pauses: [],
    startedAt: null,
    endedAt: null,
    cancelledAt: null,
    cancelReason: null,
    version: 1,
    ...overrides,
  });
}

const times = (session: AttendanceSession) =>
  session
    .toProps()
    .windows.map((w) => [
      w.index,
      w.startsAt.toISOString().slice(11, 16),
      w.endsAt.toISOString().slice(11, 16),
    ]);

describe('AttendanceSession', () => {
  it('plans equal windows over the lecture when started (Fig. 2)', () => {
    const session = scheduled();
    session.start({
      now: at('08:55'),
      policy,
      masterType: 'PHYSICAL',
      operatorUserId: 'u1',
    });

    expect(session.state).toBe('ACTIVE');
    expect(times(session)).toEqual([
      [1, '09:00', '09:10'],
      [2, '09:10', '09:20'],
      [3, '09:20', '09:30'],
      [4, '09:30', '09:40'],
    ]);
  });

  it('plans the remaining time when started late, and refuses too early or too late', () => {
    const late = scheduled();
    late.start({
      now: at('09:20'),
      policy,
      masterType: 'MOBILE',
      operatorUserId: 'u1',
    });
    expect(times(late)[0]).toEqual([1, '09:20', '09:25']);
    expect(late.toProps().operatorUserId).toBe('u1');

    expect(() =>
      scheduled().start({
        now: at('08:44'),
        policy,
        masterType: 'PHYSICAL',
        operatorUserId: 'u1',
      }),
    ).toThrowError(expect.objectContaining({ code: 'SESSION_TOO_EARLY' }));
    expect(() =>
      scheduled().start({
        now: at('09:37'),
        policy,
        masterType: 'PHYSICAL',
        operatorUserId: 'u1',
      }),
    ).toThrowError(expect.objectContaining({ code: 'SESSION_ALREADY_OVER' }));
  });

  it('moves the remaining windows by the length of a pause (SCN-04)', () => {
    const session = scheduled();
    session.start({
      now: at('09:00'),
      policy,
      masterType: 'MOBILE',
      operatorUserId: 'u1',
    });
    session.pause(at('09:15'));
    session.resume(at('09:25'));

    expect(times(session)).toEqual([
      [1, '09:00', '09:10'],
      [2, '09:10', '09:30'],
      [3, '09:30', '09:40'],
      [4, '09:40', '09:50'],
    ]);
    expect(session.toProps().planVersion).toBe(2);
    expect(session.toProps().pauses).toEqual([
      { pausedAt: at('09:15'), resumedAt: at('09:25') },
    ]);
  });

  it('cuts the plan when ended early, at the pause if it was paused', () => {
    const active = scheduled();
    active.start({
      now: at('09:00'),
      policy,
      masterType: 'PHYSICAL',
      operatorUserId: 'u1',
    });
    active.end(at('09:25'));
    expect(times(active)).toEqual([
      [1, '09:00', '09:10'],
      [2, '09:10', '09:20'],
      [3, '09:20', '09:25'],
    ]);

    const paused = scheduled();
    paused.start({
      now: at('09:00'),
      policy,
      masterType: 'PHYSICAL',
      operatorUserId: 'u1',
    });
    paused.pause(at('09:12'));
    paused.end(at('09:30'));
    expect(times(paused)).toEqual([
      [1, '09:00', '09:10'],
      [2, '09:10', '09:12'],
    ]);
    expect(paused.state).toBe('ENDED');
  });

  it('allows only the transitions of UC-07', () => {
    const session = scheduled();
    expect(() => session.pause(at('09:00'))).toThrowError(
      expect.objectContaining({
        code: 'SESSION_INVALID_STATE',
        details: expect.objectContaining({ state: 'SCHEDULED' }),
      }),
    );
    session.cancel(at('08:00'), 'Public holiday');
    expect(() =>
      session.start({
        now: at('09:00'),
        policy,
        masterType: 'PHYSICAL',
        operatorUserId: 'u1',
      }),
    ).toThrow();
    expect(() => session.changePlan({ roomId: 'r2' })).toThrow();
  });

  it('moves a running session and hands it to the phone and back', () => {
    const session = scheduled();
    session.start({
      now: at('09:00'),
      policy,
      masterType: 'PHYSICAL',
      operatorUserId: 'u1',
    });
    const windows = session.toProps().windows;

    session.changePlan({ roomId: 'r2' });
    expect(session.toProps()).toMatchObject({
      roomId: 'r2',
      masterType: 'PHYSICAL',
      operatorUserId: null,
    });

    session.changePlan({ masterType: 'MOBILE', operatorUserId: 'u1' });
    expect(session.toProps()).toMatchObject({
      masterType: 'MOBILE',
      operatorUserId: 'u1',
    });

    session.pause(at('09:12'));
    session.changePlan({ masterType: 'PHYSICAL', operatorUserId: 'u1' });
    expect(session.toProps()).toMatchObject({
      masterType: 'PHYSICAL',
      operatorUserId: null,
    });
    expect(session.toProps().windows).toEqual(windows);

    session.resume(at('09:13'));
    session.end(at('09:30'));
    expect(() => session.changePlan({ roomId: 'r3' })).toThrowError(
      expect.objectContaining({ code: 'SESSION_INVALID_STATE' }),
    );
  });

  it('respects the policy for additional evidence', () => {
    const session = scheduled();
    expect(() => session.setAdditionalEvidence(true, false)).toThrowError(
      expect.objectContaining({ code: 'ADDITIONAL_EVIDENCE_NOT_ALLOWED' }),
    );
    session.setAdditionalEvidence(true, true);
    session.start({
      now: at('09:00'),
      policy: { ...policy, additionalEvidenceAllowed: false },
      masterType: 'PHYSICAL',
      operatorUserId: 'u1',
    });
    expect(session.toProps().additionalEvidenceEnabled).toBe(false);
  });
});

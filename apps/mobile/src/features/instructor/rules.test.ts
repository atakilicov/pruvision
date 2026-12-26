import { canBroadcast, presence, tally } from './rules';

const record = (status: Parameters<typeof presence>[0]['status'], validWindows: number[] = []) => ({ status, validWindows });

describe('presence', () => {
  it('counts a pending student with evidence as checked in while the session runs', () => {
    expect(presence(record('PENDING', [1]), true)).toBe('present');
    expect(presence(record('PENDING', []), true)).toBe('open');
  });

  it('keeps the evaluated status once the session is over', () => {
    expect(presence(record('PENDING', [1, 2]), false)).toBe('open');
    expect(presence(record('REVIEW_REQUIRED', [1]), false)).toBe('open');
    expect(presence(record('VERIFIED', [1, 2, 3]), false)).toBe('present');
  });

  it('lets a decision by hand win over the evidence', () => {
    expect(presence(record('REJECTED', [1, 2, 3]), true)).toBe('absent');
    expect(presence(record('MANUALLY_APPROVED', []), true)).toBe('present');
    // In review is never shown as checked in: the rule engine already found too little.
    expect(presence(record('REVIEW_REQUIRED', [1]), true)).toBe('open');
  });
});

describe('tally', () => {
  const records = [record('PENDING', [1]), record('PENDING', [2, 3]), record('PENDING'), record('REJECTED', [1]), record('MANUALLY_APPROVED')];

  it('counts during the lecture', () => {
    expect(tally(records, true)).toEqual({ present: 3, open: 1, absent: 1 });
  });

  it('counts after the end', () => {
    expect(tally(records, false)).toEqual({ present: 1, open: 3, absent: 1 });
  });
});

describe('canBroadcast', () => {
  const session = (over: Partial<Parameters<typeof canBroadcast>[0]> = {}) => ({
    state: 'ACTIVE' as const,
    masterType: 'MOBILE' as const,
    operatorUserId: 'u-kaya' as string | null,
    ...over,
  });

  it('is the operator', () => {
    expect(canBroadcast(session(), 'u-kaya')).toBe(true);
    expect(canBroadcast(session(), 'u-other')).toBe(false);
  });

  it('is any instructor when an administrator switched the session to the phone', () => {
    expect(canBroadcast(session({ operatorUserId: null }), 'u-other')).toBe(true);
    expect(canBroadcast(session({ operatorUserId: null }), undefined)).toBe(false);
  });

  it('needs a running Mobile Master session', () => {
    expect(canBroadcast(session({ state: 'PAUSED' }), 'u-kaya')).toBe(true);
    expect(canBroadcast(session({ state: 'SCHEDULED' }), 'u-kaya')).toBe(false);
    expect(canBroadcast(session({ state: 'ENDED' }), 'u-kaya')).toBe(false);
    expect(canBroadcast(session({ masterType: 'PHYSICAL', operatorUserId: null }), 'u-kaya')).toBe(false);
  });
});

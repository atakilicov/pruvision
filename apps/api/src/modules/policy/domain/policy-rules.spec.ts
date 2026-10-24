import {
  assertNoViolations,
  coursePolicyViolations,
  institutionPolicyViolations,
  ruleViolations,
  SYSTEM_DEFAULT_POLICY,
} from './policy-rules.js';

const rules = {
  windowCount: 4,
  requiredCount: 3,
  toleranceMinutes: 5,
  additionalEvidenceAllowed: true,
};
const limits = {
  windowCountMin: 2,
  windowCountMax: 8,
  toleranceMinutesMax: 15,
};

describe('policy rules', () => {
  it('accepts the system default (RAD Fig. 2)', () => {
    expect(institutionPolicyViolations(SYSTEM_DEFAULT_POLICY)).toEqual([]);
  });

  it('requires requiredCount ≤ windowCount (UC-08 step 4)', () => {
    expect(ruleViolations({ ...rules, requiredCount: 5 })).toEqual([
      { field: 'requiredCount', rule: 'EXCEEDS_WINDOW_COUNT' },
    ]);
  });

  it('keeps every value inside the hard bounds', () => {
    expect(
      ruleViolations({
        ...rules,
        windowCount: 13,
        requiredCount: 0,
        toleranceMinutes: 31,
      }),
    ).toEqual([
      { field: 'windowCount', rule: 'OUT_OF_RANGE' },
      { field: 'requiredCount', rule: 'OUT_OF_RANGE' },
      { field: 'toleranceMinutes', rule: 'OUT_OF_RANGE' },
    ]);
  });

  it('keeps course values inside the institution limits', () => {
    expect(
      coursePolicyViolations(
        { ...rules, windowCount: 10, toleranceMinutes: 20 },
        limits,
      ),
    ).toEqual([
      { field: 'windowCount', rule: 'OUTSIDE_LIMITS' },
      { field: 'toleranceMinutes', rule: 'OUTSIDE_LIMITS' },
    ]);
  });

  it('rejects a default that breaks its own limits', () => {
    const violations = institutionPolicyViolations({
      rules: { ...rules, windowCount: 2, requiredCount: 2 },
      minAttendanceRatio: 1.5,
      limits: { windowCountMin: 3, windowCountMax: 2, toleranceMinutesMax: 15 },
    });
    expect(violations).toEqual([
      { field: 'limits.windowCountMin', rule: 'MIN_ABOVE_MAX' },
      { field: 'windowCount', rule: 'OUTSIDE_LIMITS' },
      { field: 'minAttendanceRatio', rule: 'OUT_OF_RANGE' },
    ]);
  });

  it('reports violations as POLICY_INVALID', () => {
    expect(() =>
      assertNoViolations(ruleViolations({ ...rules, requiredCount: 9 })),
    ).toThrowError(
      expect.objectContaining({ kind: 'INVALID', code: 'POLICY_INVALID' }),
    );
  });
});

import { DomainError } from '../../../shared/errors/domain-error.js';

/** The rules a session is evaluated with (RAD Fig. 2). */
export interface PolicyRules {
  windowCount: number;
  requiredCount: number;
  toleranceMinutes: number;
  additionalEvidenceAllowed: boolean;
}

/** What instructors may choose for their courses (UC-16). */
export interface InstructorLimits {
  windowCountMin: number;
  windowCountMax: number;
  toleranceMinutesMax: number;
}

export interface InstitutionPolicy {
  rules: PolicyRules;
  /** Reports highlight students below this ratio (UC-10 2a). */
  minAttendanceRatio: number;
  limits: InstructorLimits;
}

/** Hard bounds that no institution can exceed. */
export const POLICY_BOUNDS = {
  windowCount: { min: 1, max: 12 },
  toleranceMinutes: { min: 0, max: 30 },
} as const;

/** Applies until the institution saves its own default; the values of RAD Fig. 2. */
export const SYSTEM_DEFAULT_POLICY: InstitutionPolicy = {
  rules: {
    windowCount: 4,
    requiredCount: 3,
    toleranceMinutes: 5,
    additionalEvidenceAllowed: true,
  },
  minAttendanceRatio: 0.7,
  limits: { windowCountMin: 2, windowCountMax: 8, toleranceMinutesMax: 15 },
};

export interface PolicyViolation {
  field: string;
  rule:
    | 'OUT_OF_RANGE'
    | 'EXCEEDS_WINDOW_COUNT'
    | 'MIN_ABOVE_MAX'
    | 'OUTSIDE_LIMITS';
}

export function ruleViolations(rules: PolicyRules): PolicyViolation[] {
  const violations: PolicyViolation[] = [];
  if (!within(rules.windowCount, POLICY_BOUNDS.windowCount)) {
    violations.push({ field: 'windowCount', rule: 'OUT_OF_RANGE' });
  }
  if (rules.requiredCount < 1) {
    violations.push({ field: 'requiredCount', rule: 'OUT_OF_RANGE' });
  } else if (rules.requiredCount > rules.windowCount) {
    violations.push({ field: 'requiredCount', rule: 'EXCEEDS_WINDOW_COUNT' });
  }
  if (!within(rules.toleranceMinutes, POLICY_BOUNDS.toleranceMinutes)) {
    violations.push({ field: 'toleranceMinutes', rule: 'OUT_OF_RANGE' });
  }
  return violations;
}

/** UC-16: the default must itself respect the limits it sets for instructors. */
export function institutionPolicyViolations(
  policy: InstitutionPolicy,
): PolicyViolation[] {
  const { rules, limits } = policy;
  const violations = ruleViolations(rules);
  if (!within(limits.windowCountMin, POLICY_BOUNDS.windowCount)) {
    violations.push({ field: 'limits.windowCountMin', rule: 'OUT_OF_RANGE' });
  }
  if (!within(limits.windowCountMax, POLICY_BOUNDS.windowCount)) {
    violations.push({ field: 'limits.windowCountMax', rule: 'OUT_OF_RANGE' });
  }
  if (limits.windowCountMin > limits.windowCountMax) {
    violations.push({ field: 'limits.windowCountMin', rule: 'MIN_ABOVE_MAX' });
  }
  if (!within(limits.toleranceMinutesMax, POLICY_BOUNDS.toleranceMinutes)) {
    violations.push({
      field: 'limits.toleranceMinutesMax',
      rule: 'OUT_OF_RANGE',
    });
  }
  violations.push(...limitViolations(rules, limits));
  if (!(policy.minAttendanceRatio >= 0 && policy.minAttendanceRatio <= 1)) {
    violations.push({ field: 'minAttendanceRatio', rule: 'OUT_OF_RANGE' });
  }
  return violations;
}

/** UC-08 step 4: course values must stay within the institution's limits. */
export function coursePolicyViolations(
  rules: PolicyRules,
  limits: InstructorLimits,
): PolicyViolation[] {
  return [...ruleViolations(rules), ...limitViolations(rules, limits)];
}

export function assertNoViolations(violations: PolicyViolation[]): void {
  if (violations.length > 0) {
    throw DomainError.invalid(
      'POLICY_INVALID',
      'The policy values are not valid',
      {
        violations,
      },
    );
  }
}

function limitViolations(
  rules: PolicyRules,
  limits: InstructorLimits,
): PolicyViolation[] {
  const violations: PolicyViolation[] = [];
  if (
    rules.windowCount < limits.windowCountMin ||
    rules.windowCount > limits.windowCountMax
  ) {
    violations.push({ field: 'windowCount', rule: 'OUTSIDE_LIMITS' });
  }
  if (rules.toleranceMinutes > limits.toleranceMinutesMax) {
    violations.push({ field: 'toleranceMinutes', rule: 'OUTSIDE_LIMITS' });
  }
  return violations;
}

function within(value: number, bounds: { min: number; max: number }): boolean {
  return value >= bounds.min && value <= bounds.max;
}

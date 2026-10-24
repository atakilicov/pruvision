import type {
  CoursePolicyView,
  InstitutionPolicyView,
} from '../policy-catalog.js';
import type { StoredPolicyVersion } from '../policy.repository.js';

export class PolicyRulesResponse {
  windowCount: number;
  requiredCount: number;
  toleranceMinutes: number;
  additionalEvidenceAllowed: boolean;
}

export class InstructorLimitsResponse {
  windowCountMin: number;
  windowCountMax: number;
  toleranceMinutesMax: number;
}

export class InstitutionPolicyResponse {
  /** SYSTEM until the institution saves its own default. Send `version` as If-Match. */
  source: 'SYSTEM' | 'INSTITUTION';
  version: number;
  rules: PolicyRulesResponse;
  minAttendanceRatio: number;
  limits: InstructorLimitsResponse;
  updatedAt: Date | null;

  static from(view: InstitutionPolicyView): InstitutionPolicyResponse {
    return {
      source: view.source,
      version: view.version,
      rules: view.rules,
      minAttendanceRatio: view.minAttendanceRatio,
      limits: view.limits,
      updatedAt: view.updatedAt,
    };
  }
}

export class CoursePolicyResponse {
  courseId: string;
  /** COURSE when the course has its own policy, otherwise where the default comes from. */
  source: 'SYSTEM' | 'INSTITUTION' | 'COURSE';
  /** Version of the course policy (0 = follows the default). Send it as If-Match. */
  version: number;
  rules: PolicyRulesResponse;
  /** The range instructors may choose from (UC-08 step 2). */
  limits: InstructorLimitsResponse;

  static from(view: CoursePolicyView): CoursePolicyResponse {
    return {
      courseId: view.courseId,
      source: view.source,
      version: view.version,
      rules: view.rules,
      limits: view.limits,
    };
  }
}

export class PolicyVersionResponse {
  version: number;
  rules: PolicyRulesResponse;
  minAttendanceRatio: number | null;
  limits: InstructorLimitsResponse | null;
  createdByUserId: string;
  createdAt: Date;
  retiredAt: Date | null;

  static from(stored: StoredPolicyVersion): PolicyVersionResponse {
    return {
      version: stored.version,
      rules: stored.rules,
      minAttendanceRatio: stored.minAttendanceRatio,
      limits: stored.limits,
      createdByUserId: stored.createdByUserId,
      createdAt: stored.createdAt,
      retiredAt: stored.retiredAt,
    };
  }
}

import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error.js';
import { Outbox } from '../../shared/outbox/outbox.js';
import { Clock } from '../../shared/time/clock.js';
import { AuditLog } from '../audit/index.js';
import { POLICY_CHANGED, type PolicyChangedEvent } from './events.js';
import {
  assertNoViolations,
  coursePolicyViolations,
  institutionPolicyViolations,
  SYSTEM_DEFAULT_POLICY,
  type InstitutionPolicy,
  type InstructorLimits,
  type PolicyRules,
} from './domain/policy-rules.js';
import {
  PolicyRepository,
  type StoredPolicyVersion,
} from './policy.repository.js';

export type PolicySource = 'SYSTEM' | 'INSTITUTION' | 'COURSE';

export interface InstitutionPolicyView extends InstitutionPolicy {
  source: 'SYSTEM' | 'INSTITUTION';
  /** 0 while the system default applies. */
  version: number;
  versionId: string | null;
  updatedAt: Date | null;
}

export interface CoursePolicyView {
  courseId: string;
  source: PolicySource;
  /** Version of the course override; 0 when the course follows the default. */
  version: number;
  versionId: string | null;
  rules: PolicyRules;
  limits: InstructorLimits;
}

/** What a session copies when it starts (RAD decision iii). */
export interface PolicySnapshot {
  policyVersionId: string | null;
  rules: PolicyRules;
}

/**
 * Public API of the policy module. Takes the institution explicitly, so it
 * also works outside a request (e.g. sessions started by the scheduler).
 */
@Injectable()
export class PolicyCatalog {
  constructor(
    private readonly policies: PolicyRepository,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
    private readonly clock: Clock,
  ) {}

  async institutionPolicy(
    institutionId: string,
  ): Promise<InstitutionPolicyView> {
    const stored = await this.policies.latestInstitution(institutionId);
    if (!stored?.limits || stored.minAttendanceRatio === null) {
      return {
        ...SYSTEM_DEFAULT_POLICY,
        source: 'SYSTEM',
        version: 0,
        versionId: null,
        updatedAt: null,
      };
    }
    return {
      rules: stored.rules,
      minAttendanceRatio: stored.minAttendanceRatio,
      limits: stored.limits,
      source: 'INSTITUTION',
      version: stored.version,
      versionId: stored.id,
      updatedAt: stored.createdAt,
    };
  }

  /** UC-16. Applies to sessions that have not started yet. */
  @Transactional()
  async setInstitutionPolicy(
    institutionId: string,
    policy: InstitutionPolicy,
    actorUserId: string,
    expectedVersion?: number,
  ): Promise<InstitutionPolicyView> {
    assertNoViolations(institutionPolicyViolations(policy));
    await this.policies.lockScope(institutionId, null);
    const current = await this.institutionPolicy(institutionId);
    assertExpectedVersion(expectedVersion, current.version);

    const stored = await this.policies.create({
      institutionId,
      courseId: null,
      version: (await this.policies.lastVersionNumber(institutionId, null)) + 1,
      rules: policy.rules,
      minAttendanceRatio: policy.minAttendanceRatio,
      limits: policy.limits,
      createdByUserId: actorUserId,
    });
    await this.recordChange(institutionId, actorUserId, stored, {
      scope: 'INSTITUTION',
    });
    return this.institutionPolicy(institutionId);
  }

  async coursePolicy(
    institutionId: string,
    courseId: string,
  ): Promise<CoursePolicyView> {
    const [institution, override] = await Promise.all([
      this.institutionPolicy(institutionId),
      this.policies.activeCourse(institutionId, courseId),
    ]);
    return override
      ? {
          courseId,
          source: 'COURSE',
          version: override.version,
          versionId: override.id,
          rules: override.rules,
          limits: institution.limits,
        }
      : {
          courseId,
          source: institution.source,
          version: 0,
          versionId: institution.versionId,
          rules: institution.rules,
          limits: institution.limits,
        };
  }

  /** UC-08. The caller has already checked that the actor may manage the course. */
  @Transactional()
  async setCoursePolicy(
    institutionId: string,
    courseId: string,
    rules: PolicyRules,
    actorUserId: string,
    expectedVersion?: number,
  ): Promise<CoursePolicyView> {
    await this.policies.lockScope(institutionId, courseId);
    const current = await this.coursePolicy(institutionId, courseId);
    assertExpectedVersion(expectedVersion, current.version);
    assertNoViolations(coursePolicyViolations(rules, current.limits));

    const stored = await this.policies.create({
      institutionId,
      courseId,
      version:
        (await this.policies.lastVersionNumber(institutionId, courseId)) + 1,
      rules,
      createdByUserId: actorUserId,
    });
    await this.recordChange(institutionId, actorUserId, stored, {
      scope: 'COURSE',
      courseId,
    });
    return this.coursePolicy(institutionId, courseId);
  }

  /** The course follows the institution default again. */
  @Transactional()
  async revertCoursePolicy(
    institutionId: string,
    courseId: string,
    actorUserId: string,
  ): Promise<CoursePolicyView> {
    await this.policies.lockScope(institutionId, courseId);
    if (
      (await this.policies.retireCourse(
        institutionId,
        courseId,
        this.clock.now(),
      )) === 0
    ) {
      throw DomainError.notFound(
        'COURSE_POLICY_NOT_FOUND',
        'The course already follows the institution default',
      );
    }
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: actorUserId },
      action: 'POLICY_REVERTED',
      entityType: 'Course',
      entityId: courseId,
    });
    await this.publishChange(institutionId, courseId);
    return this.coursePolicy(institutionId, courseId);
  }

  /** Version history, newest first; `courseId` null for the institution default. */
  versions(
    institutionId: string,
    courseId: string | null,
  ): Promise<StoredPolicyVersion[]> {
    return this.policies.list(institutionId, courseId);
  }

  async snapshotFor(
    institutionId: string,
    courseId: string,
  ): Promise<PolicySnapshot> {
    const policy = await this.coursePolicy(institutionId, courseId);
    return { policyVersionId: policy.versionId, rules: policy.rules };
  }

  private async recordChange(
    institutionId: string,
    actorUserId: string,
    stored: StoredPolicyVersion,
    data: Record<string, unknown>,
  ): Promise<void> {
    await this.publishChange(institutionId, stored.courseId);
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: actorUserId },
      action: 'POLICY_CHANGED',
      entityType: 'PolicyVersion',
      entityId: stored.id,
      data: { ...data, version: stored.version, rules: stored.rules },
    });
  }
  /** Devices republish schedules: window plans of future sessions may change. */
  private publishChange(
    institutionId: string,
    courseId: string | null,
  ): Promise<void> {
    return this.outbox.publish<PolicyChangedEvent>(
      POLICY_CHANGED,
      { courseId },
      institutionId,
    );
  }
}

function assertExpectedVersion(
  expected: number | undefined,
  actual: number,
): void {
  if (expected !== undefined && expected !== actual) {
    throw new DomainError(
      'PRECONDITION_FAILED',
      'POLICY_VERSION_MISMATCH',
      'The policy was changed by someone else; reload and try again',
      { expectedVersion: expected, currentVersion: actual },
    );
  }
}

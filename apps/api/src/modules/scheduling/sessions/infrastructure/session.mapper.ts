import type { Prisma } from '../../../../generated/prisma/client.js';
import type {
  SessionPolicy,
  SessionProps,
} from '../domain/attendance-session.js';

export const SESSION_AGGREGATE = {
  omit: { identifierSecret: true },
  include: {
    windows: { orderBy: { index: 'asc' } },
    pauses: { orderBy: { pausedAt: 'asc' } },
  },
} satisfies Prisma.AttendanceSessionDefaultArgs;

export type SessionAggregateRow = Prisma.AttendanceSessionGetPayload<
  typeof SESSION_AGGREGATE
>;

export function toSessionProps(row: SessionAggregateRow): SessionProps {
  return {
    id: row.id,
    institutionId: row.institutionId,
    courseId: row.courseId,
    roomId: row.roomId,
    instructorUserId: row.instructorUserId,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    state: row.state,
    masterType: row.masterType,
    operatorUserId: row.operatorUserId,
    additionalEvidenceEnabled: row.additionalEvidenceEnabled,
    planVersion: row.planVersion,
    policy: toPolicy(row),
    windows: row.windows.map((w) => ({
      index: w.index,
      startsAt: w.startsAt,
      endsAt: w.endsAt,
    })),
    pauses: row.pauses.map((p) => ({
      pausedAt: p.pausedAt,
      resumedAt: p.resumedAt,
    })),
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    version: row.version,
  };
}

/** Columns of the session row, without relations, ID and version. */
export function toSessionColumns(props: SessionProps) {
  return {
    roomId: props.roomId,
    state: props.state,
    masterType: props.masterType,
    operatorUserId: props.operatorUserId,
    additionalEvidenceEnabled: props.additionalEvidenceEnabled,
    planVersion: props.planVersion,
    policyVersionId: props.policy?.policyVersionId ?? null,
    policyWindowCount: props.policy?.windowCount ?? null,
    policyRequiredCount: props.policy?.requiredCount ?? null,
    policyToleranceMinutes: props.policy?.toleranceMinutes ?? null,
    policyAdditionalEvidenceAllowed:
      props.policy?.additionalEvidenceAllowed ?? null,
    startedAt: props.startedAt,
    endedAt: props.endedAt,
    cancelledAt: props.cancelledAt,
    cancelReason: props.cancelReason,
  };
}

function toPolicy(row: SessionAggregateRow): SessionPolicy | null {
  if (
    row.policyWindowCount === null ||
    row.policyRequiredCount === null ||
    row.policyToleranceMinutes === null ||
    row.policyAdditionalEvidenceAllowed === null
  ) {
    return null;
  }
  return {
    policyVersionId: row.policyVersionId,
    windowCount: row.policyWindowCount,
    requiredCount: row.policyRequiredCount,
    toleranceMinutes: row.policyToleranceMinutes,
    additionalEvidenceAllowed: row.policyAdditionalEvidenceAllowed,
  };
}

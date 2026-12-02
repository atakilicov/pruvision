import type {
  GenerationResult,
  SessionDetails,
  SessionPlan,
} from '../sessions.service.js';

export class SessionWindowResponse {
  /** 1-based (W1 … Wn). */
  index: number;
  startsAt: Date;
  endsAt: Date;
}

export class SessionPolicyResponse {
  windowCount: number;
  requiredCount: number;
  toleranceMinutes: number;
  additionalEvidenceAllowed: boolean;
}

export class SessionResponse {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  roomId: string;
  roomName: string;
  instructorUserId: string;
  /** Full name of the session's instructor; null when unknown. */
  instructorName: string | null;
  /** Students enrolled in the course. */
  enrolledCount: number;
  startsAt: Date;
  endsAt: Date;
  state: 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
  masterType: 'PHYSICAL' | 'MOBILE';
  /** Instructor running the Mobile Master. */
  operatorUserId: string | null;
  additionalEvidenceEnabled: boolean;
  /** Changes whenever the window times change (e.g. after a pause). */
  planVersion: number;
  /** Send as If-Match on session commands. */
  version: number;
  /** Snapshot taken at the start; null before. */
  policy: SessionPolicyResponse | null;
  /** Planned at the start; empty before. */
  windows: SessionWindowResponse[];
  startedAt: Date | null;
  endedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;

  static from({
    session: view,
    instructorName,
    enrolledCount,
  }: SessionDetails): SessionResponse {
    return {
      id: view.id,
      courseId: view.courseId,
      courseCode: view.course.code,
      courseTitle: view.course.title,
      roomId: view.roomId,
      roomName: view.room.name,
      instructorUserId: view.instructorUserId,
      instructorName,
      enrolledCount,
      startsAt: view.startsAt,
      endsAt: view.endsAt,
      state: view.state,
      masterType: view.masterType,
      operatorUserId: view.operatorUserId,
      additionalEvidenceEnabled: view.additionalEvidenceEnabled,
      planVersion: view.planVersion,
      version: view.version,
      policy:
        view.policyWindowCount === null
          ? null
          : {
              windowCount: view.policyWindowCount,
              requiredCount: view.policyRequiredCount ?? 0,
              toleranceMinutes: view.policyToleranceMinutes ?? 0,
              additionalEvidenceAllowed:
                view.policyAdditionalEvidenceAllowed ?? false,
            },
      windows: view.windows.map((w) => ({
        index: w.index,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
      })),
      startedAt: view.startedAt,
      endedAt: view.endedAt,
      cancelledAt: view.cancelledAt,
      cancelReason: view.cancelReason,
    };
  }
}

export class PlanWindowResponse {
  index: number;
  /** Null until the session has started. */
  startsAt: Date | null;
  endsAt: Date | null;
  /** BLE identifier to advertise during this window (hex). */
  bleToken: string;
}

export class SessionPlanResponse {
  sessionId: string;
  state: 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
  /** Re-fetch the plan when this changes. */
  planVersion: number;
  windows: PlanWindowResponse[];

  static from(plan: SessionPlan): SessionPlanResponse {
    return plan;
  }
}

export class GenerationResultResponse {
  termId: string;
  dryRun: boolean;
  /** Lectures in the term according to the timetable. */
  planned: number;
  created: number;
  alreadyExisting: number;
  skippedHolidays: number;
  /** Lectures that are over, or too close to their end to hold every window; never created. */
  skippedPast: number;

  static from(result: GenerationResult): GenerationResultResponse {
    return result;
  }
}

export class SessionQrResponse {
  /** Encode as a QR code; students scan it with "Add evidence". */
  payload: string;
  windowIndex: number;
  /** A new code is needed after this time (next window). */
  expiresAt: Date;
}

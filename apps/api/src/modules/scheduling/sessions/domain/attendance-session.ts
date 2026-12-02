import { DomainError } from '../../../../shared/errors/domain-error.js';
import {
  planWindows,
  PlannedWindow,
  shiftAfterPause,
  truncateAt,
} from './window-plan.js';

export type SessionState =
  'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
export type MasterType = 'PHYSICAL' | 'MOBILE';

/** Copied from the course policy when the session starts (RAD decision iii). */
export interface SessionPolicy {
  policyVersionId: string | null;
  windowCount: number;
  requiredCount: number;
  toleranceMinutes: number;
  additionalEvidenceAllowed: boolean;
}

export interface SessionPause {
  pausedAt: Date;
  resumedAt: Date | null;
}

export interface SessionProps {
  id: string;
  institutionId: string;
  courseId: string;
  roomId: string;
  instructorUserId: string;
  startsAt: Date;
  endsAt: Date;
  state: SessionState;
  masterType: MasterType;
  operatorUserId: string | null;
  additionalEvidenceEnabled: boolean;
  planVersion: number;
  policy: SessionPolicy | null;
  windows: PlannedWindow[];
  pauses: SessionPause[];
  startedAt: Date | null;
  endedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  /** Optimistic concurrency; the repository increments it on save. */
  version: number;
}

/** How long before the planned start an instructor may start a session. */
export const EARLY_START_MINUTES = 15;
/** Each window must last at least this long. */
export const MIN_WINDOW_MS = 60_000;

/**
 * Lifecycle of one lecture (UC-06, UC-07, Fig. 10):
 * SCHEDULED → ACTIVE ⇄ PAUSED → ENDED, or SCHEDULED → CANCELLED.
 */
export class AttendanceSession {
  private constructor(private props: SessionProps) {}

  static restore(props: SessionProps): AttendanceSession {
    return new AttendanceSession({
      ...props,
      windows: [...props.windows],
      pauses: [...props.pauses],
    });
  }

  /** A copy of the current state, e.g. for the repository. */
  toProps(): SessionProps {
    return {
      ...this.props,
      windows: [...this.props.windows],
      pauses: [...this.props.pauses],
    };
  }

  get id() {
    return this.props.id;
  }
  get courseId() {
    return this.props.courseId;
  }
  get state() {
    return this.props.state;
  }
  get masterType() {
    return this.props.masterType;
  }
  get version() {
    return this.props.version;
  }
  get startsAt() {
    return this.props.startsAt;
  }
  get endsAt() {
    return this.props.endsAt;
  }
  get policy() {
    return this.props.policy;
  }

  /**
   * Fixes the policy snapshot and the window plan. Windows cover the rest of
   * the planned lecture, from the later of `now` and the planned start.
   */
  start(input: {
    now: Date;
    policy: SessionPolicy;
    masterType: MasterType;
    /** The instructor starting it; null when the session clock starts it. */
    operatorUserId: string | null;
  }): void {
    this.assertState('start', 'SCHEDULED');
    const { now, policy } = input;
    const earliest =
      this.props.startsAt.getTime() - EARLY_START_MINUTES * 60_000;
    if (now.getTime() < earliest) {
      throw DomainError.conflict(
        'SESSION_TOO_EARLY',
        'The session cannot be started yet',
        {
          earliestStart: new Date(earliest),
        },
      );
    }
    const from = now > this.props.startsAt ? now : this.props.startsAt;
    const remaining = this.props.endsAt.getTime() - from.getTime();
    if (remaining < policy.windowCount * MIN_WINDOW_MS) {
      throw DomainError.conflict(
        'SESSION_ALREADY_OVER',
        'Too little of the session is left to start it',
      );
    }
    this.props = {
      ...this.props,
      state: 'ACTIVE',
      startedAt: now,
      policy,
      masterType: input.masterType,
      operatorUserId:
        input.masterType === 'MOBILE' ? input.operatorUserId : null,
      additionalEvidenceEnabled:
        this.props.additionalEvidenceEnabled &&
        policy.additionalEvidenceAllowed,
      windows: planWindows(from, this.props.endsAt, policy.windowCount),
    };
  }

  pause(now: Date): void {
    this.assertState('pause', 'ACTIVE');
    this.props = {
      ...this.props,
      state: 'PAUSED',
      pauses: [...this.props.pauses, { pausedAt: now, resumedAt: null }],
    };
  }

  /** Remaining windows move by the length of the pause; the plan version changes. */
  resume(now: Date): void {
    this.assertState('resume', 'PAUSED');
    const open = this.openPause();
    const pauseMs = Math.max(0, now.getTime() - open.pausedAt.getTime());
    this.props = {
      ...this.props,
      state: 'ACTIVE',
      windows: shiftAfterPause(this.props.windows, open.pausedAt, pauseMs),
      pauses: this.closeOpenPause(now),
      planVersion: this.props.planVersion + 1,
    };
  }

  /** Ending early cuts the window in progress and drops windows not yet started. */
  end(now: Date): void {
    this.assertState('end', 'ACTIVE', 'PAUSED');
    const cutoff =
      this.props.state === 'PAUSED' ? this.openPause().pausedAt : now;
    const windows = truncateAt(this.props.windows, cutoff);
    this.props = {
      ...this.props,
      state: 'ENDED',
      endedAt: now,
      pauses:
        this.props.state === 'PAUSED'
          ? this.closeOpenPause(now)
          : this.props.pauses,
      windows,
      planVersion:
        windows.length === this.props.windows.length &&
        windows.every(
          (w, i) =>
            w.endsAt.getTime() === this.props.windows[i].endsAt.getTime(),
        )
          ? this.props.planVersion
          : this.props.planVersion + 1,
    };
  }

  /** UC-07, e.g. a public holiday. */
  cancel(now: Date, reason: string): void {
    this.assertState('cancel', 'SCHEDULED');
    this.props = {
      ...this.props,
      state: 'CANCELLED',
      cancelledAt: now,
      cancelReason: reason,
    };
  }

  /**
   * UC-07: room and attendance mode. Before the start this only changes the
   * plan. While the session runs it handles interruptions: the lecture moves
   * to another room, or the classroom device fails and the instructor's phone
   * takes over (and back). Windows and tokens stay the same, so evidence
   * already collected keeps counting; the phone switching to Mobile Master
   * becomes its operator.
   */
  changePlan(change: {
    roomId?: string;
    masterType?: MasterType;
    /** Who asks; becomes the operator when a running session goes mobile. */
    operatorUserId?: string | null;
  }): void {
    this.assertState('change the plan of', 'SCHEDULED', 'ACTIVE', 'PAUSED');
    const masterType = change.masterType ?? this.props.masterType;
    const running = this.props.state !== 'SCHEDULED';
    let operatorUserId = this.props.operatorUserId;
    if (running && masterType !== this.props.masterType) {
      operatorUserId =
        masterType === 'MOBILE' ? (change.operatorUserId ?? null) : null;
    }
    this.props = {
      ...this.props,
      roomId: change.roomId ?? this.props.roomId,
      masterType,
      operatorUserId,
    };
  }

  /** True once the session started and until it ends. */
  get isRunning(): boolean {
    return this.props.state === 'ACTIVE' || this.props.state === 'PAUSED';
  }

  get roomId() {
    return this.props.roomId;
  }

  /**
   * UC-04 precondition. Before the start the course's current policy decides;
   * afterwards the snapshot does.
   */
  setAdditionalEvidence(
    enabled: boolean,
    allowedByCurrentPolicy: boolean,
  ): void {
    this.assertState(
      'change additional evidence of',
      'SCHEDULED',
      'ACTIVE',
      'PAUSED',
    );
    const allowed =
      this.props.policy?.additionalEvidenceAllowed ?? allowedByCurrentPolicy;
    if (enabled && !allowed) {
      throw DomainError.invalid(
        'ADDITIONAL_EVIDENCE_NOT_ALLOWED',
        'The attendance policy does not allow additional evidence for this course',
      );
    }
    this.props = { ...this.props, additionalEvidenceEnabled: enabled };
  }

  private assertState(action: string, ...allowed: SessionState[]): void {
    if (!allowed.includes(this.props.state)) {
      throw DomainError.conflict(
        'SESSION_INVALID_STATE',
        `Cannot ${action} a session that is ${this.props.state.toLowerCase()}`,
        { state: this.props.state, allowed },
      );
    }
  }

  private openPause(): SessionPause {
    const open = this.props.pauses.at(-1);
    if (!open || open.resumedAt)
      throw new Error('A paused session must have an open pause');
    return open;
  }

  private closeOpenPause(now: Date): SessionPause[] {
    return this.props.pauses.map((p) =>
      p.resumedAt ? p : { ...p, resumedAt: now },
    );
  }
}

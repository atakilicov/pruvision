import { randomBytes } from 'node:crypto';
import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import type {
  CalendarException,
  TimetableSlot,
} from '../../../generated/prisma/client.js';
import { SecretBox } from '../../../shared/crypto/secret-box.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { qrPayload } from '../../../shared/identifiers/qr-token.js';
import { bleToken } from '../../../shared/identifiers/window-token.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { formatDateOnly } from '../../../shared/time/date-only.js';
import { formatTimeOfDay } from '../../../shared/time/time-of-day.js';
import { AuditLog } from '../../audit/index.js';
import { MemberDirectory } from '../../identity/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { PolicyCatalog } from '../../policy/index.js';
import { CoursesService } from '../courses/courses.service.js';
import { EnrollmentsRepository } from '../enrollments/enrollments.repository.js';
import { SESSIONS_GENERATED, type SessionsGeneratedEvent } from '../events.js';
import { RoomsRepository } from '../rooms/rooms.repository.js';
import { TermsService } from '../terms/terms.service.js';
import { TimetableRepository } from '../timetable/timetable.repository.js';
import {
  AttendanceSession,
  EARLY_START_MINUTES,
  type MasterType,
  type SessionState,
} from './domain/attendance-session.js';
import { planOccurrences } from './domain/occurrence-planner.js';
import {
  SessionAudience,
  SessionQueries,
  type SessionRangeFilter,
  type SessionView,
} from './infrastructure/session.queries.js';
import {
  SessionRepository,
  type StartedSlotSession,
} from './infrastructure/session.repository.js';
import { SessionLifecycle } from './session-lifecycle.js';

const MAX_RANGE_DAYS = 62;

export interface SessionPlan {
  sessionId: string;
  state: SessionState;
  planVersion: number;
  windows: {
    index: number;
    startsAt: Date | null;
    endsAt: Date | null;
    bleToken: string;
  }[];
}

/** A session with who teaches it and how many attend, as the API returns it. */
export interface SessionDetails {
  session: SessionView;
  /** Null when the instructor is not (or no longer) a member. */
  instructorName: string | null;
  enrolledCount: number;
}

export interface GenerationResult {
  termId: string;
  dryRun: boolean;
  planned: number;
  created: number;
  alreadyExisting: number;
  skippedHolidays: number;
  skippedPast: number;
}

/** Session generation (UC-12) and lifecycle (UC-06, UC-07). */
@Injectable()
export class SessionsService {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly queries: SessionQueries,
    private readonly courses: CoursesService,
    private readonly terms: TermsService,
    private readonly timetable: TimetableRepository,
    private readonly rooms: RoomsRepository,
    private readonly enrollments: EnrollmentsRepository,
    private readonly members: MemberDirectory,
    private readonly institutions: InstitutionDirectory,
    private readonly catalog: PolicyCatalog,
    private readonly audit: AuditLog,
    private readonly secretBox: SecretBox,
    private readonly lifecycle: SessionLifecycle,
    private readonly outbox: Outbox,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  /** Admins see every session; instructors those of their courses. */
  async list(filter: SessionRangeFilter): Promise<SessionDetails[]> {
    assertRange(filter);
    const audience = this.isAdmin()
      ? undefined
      : { instructorUserId: this.tenant.user.userId };
    return this.details(
      await this.queries.findInRange(
        this.tenant.institutionId,
        filter,
        audience,
      ),
    );
  }

  /** UC-02: the caller's own sessions as instructor and/or enrolled student. */
  async mySchedule(
    range: SessionRangeFilter,
    as?: 'STUDENT' | 'INSTRUCTOR',
  ): Promise<SessionDetails[]> {
    assertRange(range);
    const { instructorUserId, studentUserId } = this.audienceOfCaller();
    const audience =
      as === 'STUDENT'
        ? { studentUserId }
        : as === 'INSTRUCTOR'
          ? { instructorUserId }
          : { instructorUserId, studentUserId };
    // Asked for a side the caller does not have: nothing, not everything.
    if (!audience.instructorUserId && !audience.studentUserId) return [];
    return this.details(
      await this.queries.findInRange(
        this.tenant.institutionId,
        range,
        audience,
      ),
    );
  }

  async get(id: string): Promise<SessionDetails> {
    const view = await this.queries.findById(this.tenant.institutionId, id);
    const visible =
      view &&
      (this.isAdmin() ||
        (await this.queries.isInAudience(id, this.audienceOfCaller())));
    if (!view || !visible) throw sessionNotFound(id);
    return this.detail(view);
  }

  /** Creates the term's sessions from the timetable; safe to run again. */
  @Transactional()
  async generate(termId: string, dryRun: boolean): Promise<GenerationResult> {
    const institutionId = this.tenant.institutionId;
    const slots = (
      await this.timetable.findForTerm(institutionId, termId)
    ).filter((s) => s.instructorUserId !== null);
    const { plan, upcoming, fresh } = await this.planFor(termId, slots);

    let created = 0;
    if (!dryRun && fresh.length > 0) {
      created = await this.createSessions(slots, fresh);
      await this.audit.record({
        institutionId,
        actor: { type: 'USER', userId: this.tenant.user.userId },
        action: 'SESSIONS_GENERATED',
        entityType: 'Term',
        entityId: termId,
        data: { created },
      });
      await this.publishGenerated(
        termId,
        fresh.map((o) => slots.find((s) => s.id === o.slotId)!.roomId),
      );
    }
    return {
      termId,
      dryRun,
      planned: plan.occurrences.length,
      created,
      alreadyExisting: upcoming.length - fresh.length,
      skippedHolidays: plan.skippedHolidays,
      skippedPast: plan.occurrences.length - upcoming.length,
    };
  }

  /**
   * UC-12: keeps a slot's upcoming sessions in step with the slot, so a change
   * reaches the Physical Master without a separate generation run. Sessions
   * still SCHEDULED are replaced; started, ended and cancelled ones stay.
   * With `removed`, the slot is about to be deleted and only loses them.
   */
  @Transactional()
  async syncSlot(
    termId: string,
    slotId: string,
    options: { removed?: boolean; previousRoomId?: string } = {},
  ): Promise<{ created: number; nextSessionAt: Date | null }> {
    const institutionId = this.tenant.institutionId;
    const deleted = await this.sessions.deleteUpcoming(
      slotId,
      this.clock.now(),
    );
    const slot = options.removed
      ? undefined
      : (await this.timetable.findForTerm(institutionId, termId)).find(
          (s) => s.id === slotId && s.instructorUserId !== null,
        );
    let created = 0;
    let nextSessionAt: Date | null = null;
    if (slot) {
      const { upcoming, fresh, started } = await this.planFor(termId, [slot]);
      if (fresh.length > 0) created = await this.createSessions([slot], fresh);
      nextSessionAt = upcoming[0]?.startsAt ?? null;
      await this.followRunning(slot, started);
    }
    if (deleted + created > 0) {
      await this.publishGenerated(
        termId,
        [options.previousRoomId, slot?.roomId].filter((id): id is string =>
          Boolean(id),
        ),
      );
    }
    return { created, nextSessionAt };
  }

  /**
   * UC-12: a day without classes. The term's lectures on that day that have
   * not started are removed with it, so no Physical Master broadcasts and no
   * record is opened on a holiday.
   */
  @Transactional()
  async excludeDay(
    termId: string,
    input: { date: string; reason: string },
  ): Promise<CalendarException> {
    const exception = await this.terms.addException(termId, input);
    const institutionId = this.tenant.institutionId;
    const slots = await this.timetable.findForTerm(institutionId, termId);
    const roomIds = await this.sessions.deleteScheduledBetween(
      slots.map((s) => s.id),
      await this.dayRange(input.date),
      this.clock.now(),
    );
    if (roomIds.length > 0) await this.publishGenerated(termId, roomIds);
    return exception;
  }

  /** The day has classes again: its lectures that are still to come return. */
  @Transactional()
  async restoreDay(termId: string, date: string): Promise<void> {
    await this.terms.removeException(termId, date);
    const institutionId = this.tenant.institutionId;
    const slots = (
      await this.timetable.findForTerm(institutionId, termId)
    ).filter((s) => s.instructorUserId !== null);
    const { from, to } = await this.dayRange(date);
    const { fresh } = await this.planFor(termId, slots);
    const back = fresh.filter((o) => o.startsAt >= from && o.startsAt < to);
    if (back.length === 0) return;
    await this.createSessions(slots, back);
    await this.publishGenerated(
      termId,
      back.map((o) => slots.find((s) => s.id === o.slotId)!.roomId),
    );
  }

  /** A calendar day of the institution as instants. */
  private async dayRange(date: string): Promise<{ from: Date; to: Date }> {
    const institution = await this.institutions.findById(
      this.tenant.institutionId,
    );
    const start = DateTime.fromISO(date, {
      zone: institution?.timeZone ?? 'Europe/Istanbul',
    }).startOf('day');
    return { from: start.toJSDate(), to: start.plus({ days: 1 }).toJSDate() };
  }

  /**
   * A lecture of the slot running now takes the slot's new room and attendance
   * mode, as a room change during class does (UC-07); its windows and times
   * stay. If the new room is busy it stays where it is.
   */
  private async followRunning(
    slot: TimetableSlot,
    started: StartedSlotSession[],
  ): Promise<void> {
    for (const s of started) {
      if (s.state !== 'ACTIVE' && s.state !== 'PAUSED') continue;
      if (s.roomId === slot.roomId && s.masterType === slot.masterType) continue;
      try {
        await this.update(s.id, {
          roomId: slot.roomId,
          masterType: slot.masterType,
        });
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
      }
    }
  }

  /**
   * Occurrences still to come, and those without a session yet. A lecture in
   * progress counts while every verification window can still last a minute:
   * the session clock then starts it at once (api-design §7.3).
   */
  private async planFor(termId: string, slots: TimetableSlot[]) {
    const institution = await this.institutions.findById(
      this.tenant.institutionId,
    );
    const term = await this.terms.get(termId);
    const exceptions = await this.terms.listExceptions(termId);
    const plan = planOccurrences(
      {
        startsOn: formatDateOnly(term.startsOn),
        endsOn: formatDateOnly(term.endsOn),
        exceptions: exceptions.map((e) => formatDateOnly(e.date)),
        timeZone: institution?.timeZone ?? 'Europe/Istanbul',
      },
      slots.map((s) => ({
        id: s.id,
        dayOfWeek: s.dayOfWeek,
        startTime: formatTimeOfDay(s.startTime),
        endTime: formatTimeOfDay(s.endTime),
      })),
    );
    const now = this.clock.now();
    const slotById = new Map(slots.map((s) => [s.id, s]));
    const windowCounts = new Map<string, number>();
    const upcoming: typeof plan.occurrences = [];
    for (const o of plan.occurrences) {
      if (o.startsAt > now) {
        upcoming.push(o);
        continue;
      }
      if (o.endsAt <= now) continue;
      const courseId = slotById.get(o.slotId)!.courseId;
      let windowCount = windowCounts.get(courseId);
      if (windowCount === undefined) {
        windowCount = (
          await this.catalog.coursePolicy(this.tenant.institutionId, courseId)
        ).rules.windowCount;
        windowCounts.set(courseId, windowCount);
      }
      if (o.endsAt.getTime() - now.getTime() >= windowCount * 60_000) {
        upcoming.push(o);
      }
    }
    const slotIds = slots.map((s) => s.id);
    const existing = await this.sessions.existingSlotStarts(slotIds);
    // One lecture per slot and day: after a slot moves, a day whose lecture
    // already started (or was cancelled) gets no second session at the new time.
    const zone = institution?.timeZone ?? 'Europe/Istanbul';
    const dayOf = (slotId: string, at: Date) =>
      `${slotId}|${DateTime.fromJSDate(at, { zone }).toISODate()}`;
    const started = await this.sessions.startedSince(
      slotIds,
      new Date(now.getTime() - 2 * 86_400_000),
    );
    const startedDays = new Set(started.map((s) => dayOf(s.slotId, s.startsAt)));
    const fresh = upcoming.filter(
      (o) =>
        !existing.has(`${o.slotId}|${o.startsAt.toISOString()}`) &&
        !startedDays.has(dayOf(o.slotId, o.startsAt)),
    );
    return { plan, upcoming, fresh, started };
  }

  private createSessions(
    slots: TimetableSlot[],
    occurrences: { slotId: string; startsAt: Date; endsAt: Date }[],
  ): Promise<number> {
    const slotById = new Map(slots.map((s) => [s.id, s]));
    return this.sessions.createScheduled(
      occurrences.map((o) => {
        const slot = slotById.get(o.slotId)!;
        return {
          institutionId: this.tenant.institutionId,
          courseId: slot.courseId,
          roomId: slot.roomId,
          slotId: slot.id,
          instructorUserId: slot.instructorUserId!,
          startsAt: o.startsAt,
          endsAt: o.endsAt,
          masterType: slot.masterType,
          identifierSecret: this.secretBox.seal(randomBytes(32)),
        };
      }),
    );
  }

  /** Devices in these rooms get their schedule again (api-design §8). */
  private publishGenerated(termId: string, roomIds: string[]): Promise<void> {
    return this.outbox.publish<SessionsGeneratedEvent>(
      SESSIONS_GENERATED,
      { termId, roomIds: [...new Set(roomIds)] },
      this.tenant.institutionId,
    );
  }

  start(
    id: string,
    masterType?: MasterType,
    expectedVersion?: number,
  ): Promise<SessionDetails> {
    return this.command(
      id,
      'SESSION_STARTED',
      expectedVersion,
      async (session) => {
        session.start({
          now: this.clock.now(),
          policy: await this.lifecycle.policyFor(
            this.tenant.institutionId,
            session.courseId,
          ),
          masterType: masterType ?? session.masterType,
          operatorUserId: await this.operatorFor(session.courseId),
        });
      },
    );
  }

  pause(id: string, expectedVersion?: number): Promise<SessionDetails> {
    return this.command(id, 'SESSION_PAUSED', expectedVersion, (s) =>
      s.pause(this.clock.now()),
    );
  }

  resume(id: string, expectedVersion?: number): Promise<SessionDetails> {
    return this.command(id, 'SESSION_RESUMED', expectedVersion, (s) =>
      s.resume(this.clock.now()),
    );
  }

  end(id: string, expectedVersion?: number): Promise<SessionDetails> {
    return this.command(id, 'SESSION_ENDED', expectedVersion, (s) =>
      s.end(this.clock.now()),
    );
  }

  cancel(
    id: string,
    reason: string,
    expectedVersion?: number,
  ): Promise<SessionDetails> {
    return this.command(
      id,
      'SESSION_CANCELLED',
      expectedVersion,
      (s) => s.cancel(this.clock.now(), reason),
      { reason },
    );
  }

  update(
    id: string,
    change: {
      roomId?: string;
      masterType?: MasterType;
      additionalEvidenceEnabled?: boolean;
    },
    expectedVersion?: number,
  ): Promise<SessionDetails> {
    return this.command(
      id,
      'SESSION_UPDATED',
      expectedVersion,
      async (session) => {
        if (change.roomId && change.roomId !== session.roomId)
          await this.assertRoomFree(session, change.roomId);
        if (change.roomId || change.masterType)
          session.changePlan({
            roomId: change.roomId,
            masterType: change.masterType,
            operatorUserId: await this.operatorFor(session.courseId),
          });
        if (change.additionalEvidenceEnabled !== undefined) {
          const current = session.policy
            ? null
            : await this.catalog.coursePolicy(
                this.tenant.institutionId,
                session.courseId,
              );
          session.setAdditionalEvidence(
            change.additionalEvidenceEnabled,
            current?.rules.additionalEvidenceAllowed ?? false,
          );
        }
      },
      change,
    );
  }

  /**
   * The Mobile Master operator for a change made by the caller: an instructor
   * of the course runs it from their phone. An admin who switches a session
   * to MOBILE (e.g. from W08) does not broadcast, so nobody is fixed and the
   * course's instructors can take it.
   */
  private async operatorFor(courseId: string): Promise<string | null> {
    const course = await this.courses.requireManageable(courseId);
    const me = this.tenant.user.userId;
    return course.instructors.some((i) => i.userId === me) ? me : null;
  }

  /** Fig. 10 `getSessionPlan`: windows and BLE tokens for the Mobile Master. */
  async plan(id: string): Promise<SessionPlan> {
    const institutionId = this.tenant.institutionId;
    const view = await this.queries.findById(institutionId, id);
    if (!view) throw sessionNotFound(id);
    await this.courses.requireManageable(view.courseId);
    if (view.masterType !== 'MOBILE') {
      throw DomainError.conflict(
        'NOT_A_MOBILE_SESSION',
        'This session does not use the Mobile Master',
      );
    }
    if (view.state === 'ENDED' || view.state === 'CANCELLED') {
      throw DomainError.conflict(
        'SESSION_INVALID_STATE',
        'The session is over',
        { state: view.state },
      );
    }
    if (
      view.operatorUserId &&
      view.operatorUserId !== this.tenant.user.userId
    ) {
      throw DomainError.forbidden(
        'NOT_SESSION_OPERATOR',
        'Another instructor runs this session',
      );
    }
    const earliest = view.startsAt.getTime() - EARLY_START_MINUTES * 60_000;
    if (this.clock.now().getTime() < earliest) {
      throw DomainError.conflict(
        'SESSION_TOO_EARLY',
        'The plan is available 15 minutes before the start',
        {
          availableFrom: new Date(earliest),
        },
      );
    }

    const sealed = await this.queries.encryptedSecret(institutionId, id);
    if (!sealed) throw sessionNotFound(id);
    const secret = this.secretBox.open(sealed);
    const windowCount =
      view.policyWindowCount ??
      (await this.catalog.coursePolicy(institutionId, view.courseId)).rules
        .windowCount;
    return {
      sessionId: view.id,
      state: view.state,
      planVersion: view.planVersion,
      windows: Array.from({ length: windowCount }, (_, i) => {
        const planned = view.windows.find((w) => w.index === i + 1);
        return {
          index: i + 1,
          startsAt: planned?.startsAt ?? null,
          endsAt: planned?.endsAt ?? null,
          bleToken: bleToken(secret, i + 1),
        };
      }),
    };
  }

  /** Runs a lifecycle command for the current user on a course they manage. */
  private async command(
    id: string,
    action: string,
    expectedVersion: number | undefined,
    change: (session: AttendanceSession) => void | Promise<void>,
    data?: Record<string, unknown>,
  ): Promise<SessionDetails> {
    const institutionId = this.tenant.institutionId;
    await this.lifecycle.apply({
      institutionId,
      sessionId: id,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action,
      expectedVersion,
      authorize: async (session) => {
        await this.courses.requireManageable(session.courseId);
      },
      change,
      data,
    });
    return this.detail((await this.queries.findById(institutionId, id))!);
  }

  private async detail(view: SessionView): Promise<SessionDetails> {
    return (await this.details([view]))[0];
  }

  /** One member lookup and one enrolment count for the whole list. */
  private async details(views: SessionView[]): Promise<SessionDetails[]> {
    const [instructors, enrolled] = await Promise.all([
      this.members.findMembers(
        this.tenant.institutionId,
        views.map((v) => v.instructorUserId),
      ),
      this.enrollments.enrolledCounts(views.map((v) => v.courseId)),
    ]);
    return views.map((session) => ({
      session,
      instructorName:
        instructors.get(session.instructorUserId)?.fullName ?? null,
      enrolledCount: enrolled.get(session.courseId) ?? 0,
    }));
  }

  /** QR code for the instructor's screen during the current window (UC-04). */
  async qr(
    id: string,
  ): Promise<{ payload: string; windowIndex: number; expiresAt: Date }> {
    const institutionId = this.tenant.institutionId;
    const view = await this.queries.findById(institutionId, id);
    if (!view) throw sessionNotFound(id);
    await this.courses.requireManageable(view.courseId);
    if (view.state !== 'ACTIVE') {
      throw DomainError.conflict(
        'SESSION_INVALID_STATE',
        'The session is not running',
        { state: view.state },
      );
    }
    if (!view.additionalEvidenceEnabled) {
      throw DomainError.conflict(
        'ADDITIONAL_EVIDENCE_DISABLED',
        'Additional evidence is not enabled',
      );
    }
    const now = this.clock.now();
    const window = view.windows.find(
      (w) => w.startsAt <= now && now < w.endsAt,
    );
    if (!window)
      throw DomainError.conflict(
        'NO_ACTIVE_WINDOW',
        'No verification window is open now',
      );
    const sealed = await this.queries.encryptedSecret(institutionId, id);
    return {
      payload: qrPayload(view.id, window.index, this.secretBox.open(sealed!)),
      windowIndex: window.index,
      expiresAt: window.endsAt,
    };
  }

  private async assertRoomFree(
    session: AttendanceSession,
    roomId: string,
  ): Promise<void> {
    const institutionId = this.tenant.institutionId;
    if (!(await this.rooms.findById(institutionId, roomId))) {
      throw DomainError.invalid('ROOM_NOT_FOUND', 'The room does not exist', {
        roomId,
      });
    }
    // A running session needs the room only for what is left of it.
    const now = this.clock.now();
    const from =
      session.isRunning && now > session.startsAt ? now : session.startsAt;
    const conflicts = await this.queries.roomConflicts(
      institutionId,
      roomId,
      from,
      session.endsAt,
      session.id,
    );
    if (conflicts.length > 0) {
      throw DomainError.conflict(
        'ROOM_CONFLICT',
        'Another session uses the room at that time',
        {
          conflicts: conflicts.map((c) => ({
            sessionId: c.id,
            courseCode: c.course.code,
            startsAt: c.startsAt,
          })),
        },
      );
    }
  }

  private isAdmin(): boolean {
    return this.tenant.user.roles.includes('INSTITUTION_ADMIN');
  }

  private audienceOfCaller(): SessionAudience {
    const { userId, roles } = this.tenant.user;
    return {
      ...(roles.includes('INSTRUCTOR') && { instructorUserId: userId }),
      ...(roles.includes('STUDENT') && { studentUserId: userId }),
    };
  }
}

function assertRange(range: SessionRangeFilter): void {
  const days = (range.to.getTime() - range.from.getTime()) / 86_400_000;
  if (days <= 0 || days > MAX_RANGE_DAYS) {
    throw DomainError.invalid(
      'RANGE_INVALID',
      `'to' must be after 'from' and at most ${MAX_RANGE_DAYS} days later`,
    );
  }
}

function sessionNotFound(id: string): DomainError {
  return DomainError.notFound('SESSION_NOT_FOUND', 'Session not found', { id });
}

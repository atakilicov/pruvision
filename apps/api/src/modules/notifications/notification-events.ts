import { Injectable, OnModuleInit } from '@nestjs/common';
import { Outbox } from '../../shared/outbox/outbox.js';
import {
  RECORD_REVIEWED,
  RECORDS_EVALUATED,
  type RecordReviewedEvent,
  type RecordsEvaluatedEvent,
} from '../attendance/index.js';
import {
  DEVICE_ALERT_OPENED,
  type DeviceAlertOpenedEvent,
} from '../devices/index.js';
import { MemberDirectory } from '../identity/index.js';
import { InstitutionDirectory } from '../institution/index.js';
import {
  SchedulingFacade,
  SESSION_CANCELLED,
  SESSION_MOVED,
  type SessionCancelledEvent,
  type SessionMovedEvent,
} from '../scheduling/index.js';
import { formatWhen, type Locale, type Notice } from './domain/messages.js';
import {
  NotificationDispatcher,
  type Recipient,
} from './notification-dispatcher.js';

/** Turns domain events into notifications for the people concerned (S07). */
@Injectable()
export class NotificationEvents implements OnModuleInit {
  constructor(
    private readonly outbox: Outbox,
    private readonly dispatcher: NotificationDispatcher,
    private readonly scheduling: SchedulingFacade,
    private readonly members: MemberDirectory,
    private readonly institutions: InstitutionDirectory,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<RecordsEvaluatedEvent>(
      RECORDS_EVALUATED,
      ({ institutionId, payload }) =>
        this.recordsEvaluated(institutionId!, payload),
    );
    this.outbox.subscribe<RecordReviewedEvent>(
      RECORD_REVIEWED,
      ({ institutionId, payload }) =>
        this.recordReviewed(institutionId!, payload),
    );
    this.outbox.subscribe<SessionCancelledEvent>(
      SESSION_CANCELLED,
      ({ institutionId, payload }) =>
        this.sessionCancelled(institutionId!, payload),
    );
    this.outbox.subscribe<SessionMovedEvent>(
      SESSION_MOVED,
      ({ institutionId, payload }) =>
        this.sessionMoved(institutionId!, payload),
    );
    this.outbox.subscribe<DeviceAlertOpenedEvent>(
      DEVICE_ALERT_OPENED,
      ({ institutionId, payload }) => this.deviceAlert(institutionId!, payload),
    );
  }

  /** UC-03 step 8 (student) and 8a (instructor). */
  private async recordsEvaluated(
    institutionId: string,
    event: RecordsEvaluatedEvent,
  ): Promise<void> {
    const context = await this.lecture(
      institutionId,
      event.courseId,
      event.sessionId,
    );
    const refs = { sessionId: event.sessionId, courseId: event.courseId };
    await this.notifyEach(
      institutionId,
      event.verifiedStudentIds,
      (locale) => ({
        type: 'RECORD_VERIFIED',
        course: context.course,
        when: context.when(locale),
      }),
      refs,
    );
    if (event.reviewRequiredStudentIds.length > 0) {
      const instructors = await this.scheduling.courseInstructorIds(
        institutionId,
        event.courseId,
      );
      await this.notifyEach(
        institutionId,
        instructors,
        (locale) => ({
          type: 'REVIEW_REQUIRED',
          course: context.course,
          when: context.when(locale),
          count: event.reviewRequiredStudentIds.length,
        }),
        refs,
      );
    }
  }

  /** UC-09 step 5. */
  private async recordReviewed(
    institutionId: string,
    event: RecordReviewedEvent,
  ): Promise<void> {
    const context = await this.lecture(
      institutionId,
      event.courseId,
      event.sessionId,
    );
    await this.notifyEach(
      institutionId,
      [event.studentUserId],
      (locale) => ({
        type: 'REVIEW_DECIDED',
        course: context.course,
        when: context.when(locale),
        approved: event.decision === 'APPROVED',
        reason: event.reason,
      }),
      { recordId: event.recordId, sessionId: event.sessionId },
    );
  }

  /** UC-07 step 5. */
  private async sessionCancelled(
    institutionId: string,
    event: SessionCancelledEvent,
  ): Promise<void> {
    // A lecture closed after it was over was never held; there is nobody to warn.
    if (event.afterTheFact) return;
    const context = await this.lecture(
      institutionId,
      event.courseId,
      event.sessionId,
      event.startsAt,
    );
    const students = await this.scheduling.enrolledStudentIds(event.courseId);
    await this.notifyEach(
      institutionId,
      students,
      (locale) => ({
        type: 'SESSION_CANCELLED',
        course: context.course,
        when: context.when(locale),
        reason: event.reason,
      }),
      { sessionId: event.sessionId },
    );
  }

  private async sessionMoved(
    institutionId: string,
    event: SessionMovedEvent,
  ): Promise<void> {
    const context = await this.lecture(
      institutionId,
      event.courseId,
      event.sessionId,
      event.startsAt,
    );
    const room =
      (await this.scheduling.roomSummaries(institutionId, [event.roomId])).get(
        event.roomId,
      )?.name ?? '';
    const students = await this.scheduling.enrolledStudentIds(event.courseId);
    await this.notifyEach(
      institutionId,
      students,
      (locale) => ({
        type: 'SESSION_MOVED',
        course: context.course,
        when: context.when(locale),
        room,
      }),
      { sessionId: event.sessionId },
    );
  }

  /** UC-15 2a: Institution Admins hear about Safe Hold and silent devices. */
  private async deviceAlert(
    institutionId: string,
    event: DeviceAlertOpenedEvent,
  ): Promise<void> {
    const room = event.roomId
      ? (
          await this.scheduling.roomSummaries(institutionId, [event.roomId])
        ).get(event.roomId)?.name
      : undefined;
    const admins = await this.members.activeAdmins(institutionId);
    await this.dispatcher.notify(
      institutionId,
      admins.map((a) => ({ userId: a.userId, locale: a.locale ?? 'TR' })),
      {
        type: 'DEVICE_ALERT',
        device: room ?? event.serialNumber,
        alert: event.type,
      },
      { deviceId: event.deviceId },
    );
  }

  /** Same notice per language, recipients grouped by their language. */
  private async notifyEach(
    institutionId: string,
    userIds: string[],
    notice: (locale: Locale) => Notice,
    refs: Record<string, string>,
  ): Promise<void> {
    if (userIds.length === 0) return;
    const members = await this.members.findMembers(institutionId, userIds);
    const recipients: Recipient[] = userIds.map((userId) => ({
      userId,
      locale: members.get(userId)?.locale ?? 'TR',
    }));
    for (const locale of ['TR', 'EN'] as const) {
      const group = recipients.filter((r) => r.locale === locale);
      if (group.length > 0)
        await this.dispatcher.notify(
          institutionId,
          group,
          notice(locale),
          refs,
        );
    }
  }

  private async lecture(
    institutionId: string,
    courseId: string,
    sessionId: string,
    startsAt?: string,
  ) {
    const [courses, sessions, institution] = await Promise.all([
      this.scheduling.courseSummaries(institutionId, [courseId]),
      startsAt
        ? Promise.resolve(null)
        : this.scheduling.sessionSummaries(institutionId, [sessionId]),
      this.institutions.findById(institutionId),
    ]);
    const start = startsAt
      ? new Date(startsAt)
      : (sessions?.get(sessionId)?.startsAt ?? new Date());
    const timeZone = institution?.timeZone ?? 'Europe/Istanbul';
    return {
      course: courses.get(courseId)?.code ?? '',
      when: (locale: Locale) => formatWhen(start, timeZone, locale),
    };
  }
}

import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { TimetableSlot } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import {
  formatTimeOfDay,
  parseTimeOfDay,
} from '../../../shared/time/time-of-day.js';
import { CoursesService } from '../courses/courses.service.js';
import type { CourseWithInstructors } from '../courses/courses.repository.js';
import { PolicyCatalog } from '../../policy/index.js';
import { RoomsRepository } from '../rooms/rooms.repository.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { SlotData, TimetableRepository } from './timetable.repository.js';

export interface SlotInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string;
  instructorUserId: string;
  masterType: 'PHYSICAL' | 'MOBILE';
}

/** A saved slot and when its next session is, so the admin sees the effect. */
export interface SavedSlot {
  slot: TimetableSlot;
  nextSessionAt: Date | null;
}

/** Weekly time slots of a course (UC-12 steps 2–3). */
@Injectable()
export class TimetableService {
  constructor(
    private readonly slots: TimetableRepository,
    private readonly courses: CoursesService,
    private readonly rooms: RoomsRepository,
    private readonly sessions: SessionsService,
    private readonly catalog: PolicyCatalog,
    private readonly tenant: TenantContext,
  ) {}

  async list(courseId: string): Promise<TimetableSlot[]> {
    await this.courses.requireManageable(courseId);
    return this.slots.listForCourse(this.tenant.institutionId, courseId);
  }

  /** W04: every slot booked in the room, optionally for one term. */
  async roomTimetable(roomId: string, termId?: string) {
    const institutionId = this.tenant.institutionId;
    if (!(await this.rooms.findById(institutionId, roomId))) {
      throw DomainError.notFound('ROOM_NOT_FOUND', 'Room not found', {
        roomId,
      });
    }
    return this.slots.forRoom(institutionId, roomId, termId);
  }

  @Transactional()
  async create(courseId: string, input: SlotInput): Promise<SavedSlot> {
    const course = await this.courses.requireManageable(courseId);
    const data = await this.validated(course, input);
    const slot = await this.slots.create(
      this.tenant.institutionId,
      courseId,
      data,
    );
    const { nextSessionAt } = await this.sessions.syncSlot(
      course.termId,
      slot.id,
    );
    return { slot, nextSessionAt };
  }

  @Transactional()
  async update(
    courseId: string,
    slotId: string,
    input: Partial<SlotInput>,
  ): Promise<SavedSlot> {
    const course = await this.courses.requireManageable(courseId);
    const slot = await this.requireSlot(courseId, slotId);
    const merged: SlotInput = {
      dayOfWeek: input.dayOfWeek ?? slot.dayOfWeek,
      startTime: input.startTime ?? formatTimeOfDay(slot.startTime),
      endTime: input.endTime ?? formatTimeOfDay(slot.endTime),
      roomId: input.roomId ?? slot.roomId,
      instructorUserId: input.instructorUserId ?? slot.instructorUserId ?? '',
      masterType: input.masterType ?? slot.masterType,
    };
    const data = await this.validated(course, merged, slotId);
    const updated = await this.slots.update(
      this.tenant.institutionId,
      slotId,
      data,
    );
    const { nextSessionAt } = await this.sessions.syncSlot(
      course.termId,
      slotId,
      { previousRoomId: slot.roomId },
    );
    return { slot: updated, nextSessionAt };
  }

  /**
   * Upcoming sessions that have not started are deleted with the slot; started,
   * ended and cancelled ones stay and lose only their link to the slot.
   */
  @Transactional()
  async delete(courseId: string, slotId: string): Promise<void> {
    const course = await this.courses.requireManageable(courseId);
    const slot = await this.requireSlot(courseId, slotId);
    await this.sessions.syncSlot(course.termId, slotId, {
      removed: true,
      previousRoomId: slot.roomId,
    });
    await this.slots.delete(this.tenant.institutionId, slotId);
  }

  private async requireSlot(
    courseId: string,
    slotId: string,
  ): Promise<TimetableSlot> {
    const slot = await this.slots.findById(
      this.tenant.institutionId,
      courseId,
      slotId,
    );
    if (!slot)
      throw DomainError.notFound('SLOT_NOT_FOUND', 'Timetable slot not found', {
        slotId,
      });
    return slot;
  }

  private async validated(
    course: CourseWithInstructors,
    input: SlotInput,
    excludeId?: string,
  ): Promise<SlotData> {
    const institutionId = this.tenant.institutionId;
    const data: SlotData = {
      ...input,
      startTime: parseTimeOfDay(input.startTime),
      endTime: parseTimeOfDay(input.endTime),
    };
    if (data.endTime <= data.startTime) {
      throw DomainError.invalid(
        'SLOT_TIMES_INVALID',
        'The slot must end after it starts',
      );
    }
    // Each verification window lasts at least a minute (api-design §7.3).
    const { windowCount } = (
      await this.catalog.coursePolicy(institutionId, course.id)
    ).rules;
    const minutes =
      (data.endTime.getTime() - data.startTime.getTime()) / 60_000;
    if (minutes < windowCount) {
      throw DomainError.invalid(
        'SLOT_TOO_SHORT',
        'The slot is shorter than one minute per verification window',
        { minimumMinutes: windowCount },
      );
    }
    if (!(await this.rooms.findById(institutionId, input.roomId))) {
      throw DomainError.invalid('ROOM_NOT_FOUND', 'The room does not exist', {
        roomId: input.roomId,
      });
    }
    if (!course.instructors.some((i) => i.userId === input.instructorUserId)) {
      throw DomainError.invalid(
        'INSTRUCTOR_NOT_ASSIGNED',
        'The instructor is not assigned to this course',
        { instructorUserId: input.instructorUserId },
      );
    }
    const conflicts = await this.slots.findConflicts(
      institutionId,
      course.termId,
      data,
      excludeId,
    );
    if (conflicts.length > 0) {
      throw DomainError.conflict(
        'SCHEDULE_CONFLICT',
        'The slot overlaps another slot',
        {
          conflicts: conflicts.map((c) => ({
            slotId: c.id,
            courseCode: c.course.code,
            dayOfWeek: c.dayOfWeek,
            startTime: formatTimeOfDay(c.startTime),
            endTime: formatTimeOfDay(c.endTime),
            reason: c.roomId === data.roomId ? 'ROOM' : 'INSTRUCTOR',
          })),
        },
      );
    }
    return data;
  }
}

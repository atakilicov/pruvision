import { Injectable } from '@nestjs/common';
import type {
  MasterType,
  TimetableSlot,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

export interface SlotData {
  dayOfWeek: number;
  startTime: Date;
  endTime: Date;
  roomId: string;
  instructorUserId: string;
  masterType: MasterType;
}

@Injectable()
export class TimetableRepository {
  constructor(private readonly db: Database) {}

  listForCourse(
    institutionId: string,
    courseId: string,
  ): Promise<TimetableSlot[]> {
    return this.db.client.timetableSlot.findMany({
      where: { institutionId, courseId },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  findById(
    institutionId: string,
    courseId: string,
    id: string,
  ): Promise<TimetableSlot | null> {
    return this.db.client.timetableSlot.findFirst({
      where: { id, institutionId, courseId },
    });
  }

  /** W04: a room's week, with the course of each slot. */
  forRoom(institutionId: string, roomId: string, termId?: string) {
    return this.db.client.timetableSlot.findMany({
      where: {
        institutionId,
        roomId,
        course: { archivedAt: null, ...(termId && { termId }) },
      },
      include: { course: { select: { code: true, title: true } } },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  /** Slots of the term's active courses. */
  findForTerm(institutionId: string, termId: string): Promise<TimetableSlot[]> {
    return this.db.client.timetableSlot.findMany({
      where: { institutionId, course: { termId, archivedAt: null } },
    });
  }

  /** Slots of the same term on the same day that overlap and share the room or the instructor. */
  findConflicts(
    institutionId: string,
    termId: string,
    slot: SlotData,
    excludeId?: string,
  ) {
    return this.db.client.timetableSlot.findMany({
      where: {
        institutionId,
        dayOfWeek: slot.dayOfWeek,
        course: { termId, archivedAt: null },
        ...(excludeId && { id: { not: excludeId } }),
        startTime: { lt: slot.endTime },
        endTime: { gt: slot.startTime },
        OR: [
          { roomId: slot.roomId },
          { instructorUserId: slot.instructorUserId },
        ],
      },
      include: { course: { select: { code: true } } },
    });
  }

  create(
    institutionId: string,
    courseId: string,
    data: SlotData,
  ): Promise<TimetableSlot> {
    return this.db.client.timetableSlot.create({
      data: { ...data, institutionId, courseId },
    });
  }

  update(
    institutionId: string,
    id: string,
    data: SlotData,
  ): Promise<TimetableSlot> {
    return this.db.client.timetableSlot.update({
      where: { id, institutionId },
      data,
    });
  }

  async delete(institutionId: string, id: string): Promise<void> {
    await this.db.client.timetableSlot.delete({ where: { id, institutionId } });
  }
}

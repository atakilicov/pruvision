import type { TimetableSlot } from '../../../../generated/prisma/client.js';
import { formatTimeOfDay } from '../../../../shared/time/time-of-day.js';

export class TimetableSlotResponse {
  id: string;
  courseId: string;
  dayOfWeek: number;
  /** HH:mm local time */
  startTime: string;
  endTime: string;
  roomId: string;
  instructorUserId: string | null;
  masterType: 'PHYSICAL' | 'MOBILE';

  static from(slot: TimetableSlot): TimetableSlotResponse {
    return {
      id: slot.id,
      courseId: slot.courseId,
      dayOfWeek: slot.dayOfWeek,
      startTime: formatTimeOfDay(slot.startTime),
      endTime: formatTimeOfDay(slot.endTime),
      roomId: slot.roomId,
      instructorUserId: slot.instructorUserId,
      masterType: slot.masterType,
    };
  }
}

export class RoomSlotResponse extends TimetableSlotResponse {
  courseCode: string;
  courseTitle: string;

  static fromRoomSlot(
    slot: TimetableSlot & { course: { code: string; title: string } },
  ): RoomSlotResponse {
    return {
      ...TimetableSlotResponse.from(slot),
      courseCode: slot.course.code,
      courseTitle: slot.course.title,
    };
  }
}

export class SavedSlotResponse extends TimetableSlotResponse {
  /** Start of the slot's next session (it may be running now); null when the term has none left. */
  nextSessionAt: Date | null;

  static fromSaved(saved: {
    slot: TimetableSlot;
    nextSessionAt: Date | null;
  }): SavedSlotResponse {
    return {
      ...TimetableSlotResponse.from(saved.slot),
      nextSessionAt: saved.nextSessionAt,
    };
  }
}

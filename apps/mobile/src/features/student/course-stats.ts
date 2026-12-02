// Numbers behind the student's attendance screens. The ratio is the backend's
// (CourseAttendanceResponse): verified + approved out of evaluated sessions,
// where evaluated also counts the ones still in review.

import type { ClassSession, CourseAttendance } from '@/lib/api/queries';
import { time, weekday } from '@/lib/format';

type Counts = CourseAttendance['counts'];

export function tally(counts: Counts) {
  const verified = counts.VERIFIED ?? 0;
  const approved = counts.MANUALLY_APPROVED ?? 0;
  const review = counts.REVIEW_REQUIRED ?? 0;
  const rejected = counts.REJECTED ?? 0;
  const pending = counts.PENDING ?? 0;
  const present = verified + approved;
  const evaluated = present + review + rejected;
  return { verified, approved, review, rejected, pending, present, evaluated, ratio: evaluated > 0 ? present / evaluated : null };
}

/** The counts of all courses together. */
export function overall(courses: CourseAttendance[]): Counts {
  const sum: Counts = {};
  for (const c of courses) {
    for (const [k, v] of Object.entries(c.counts) as [keyof Counts, number | undefined][]) sum[k] = (sum[k] ?? 0) + (v ?? 0);
  }
  return sum;
}

export interface WeeklySlot {
  key: string;
  day: string;
  starts: string;
  ends: string;
  room: string;
  instructor: string | null;
  masterType: ClassSession['masterType'];
}

/** When and where a course meets, read off its coming sessions (one row per weekday and time). */
export function weeklySlots(sessions: ClassSession[], courseId: string): WeeklySlot[] {
  const slots = new Map<string, WeeklySlot & { order: number }>();
  for (const s of sessions) {
    if (s.courseId !== courseId || s.state === 'CANCELLED') continue;
    const at = new Date(s.startsAt);
    const key = `${at.getDay()}-${time(at)}`;
    if (slots.has(key)) continue;
    slots.set(key, {
      key,
      order: ((at.getDay() + 6) % 7) * 1440 + at.getHours() * 60 + at.getMinutes(),
      day: weekday(at, 'short'),
      starts: time(at),
      ends: time(s.endsAt),
      room: s.roomName,
      instructor: s.instructorName,
      masterType: s.masterType,
    });
  }
  return [...slots.values()].sort((a, b) => a.order - b.order);
}

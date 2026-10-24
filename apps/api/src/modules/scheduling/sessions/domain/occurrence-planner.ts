import { DateTime } from 'luxon';

/** A weekly timetable slot in the institution's local time (UC-12). */
export interface WeeklySlot {
  id: string;
  /** ISO day of week, 1 = Monday. */
  dayOfWeek: number;
  /** HH:mm, local time. */
  startTime: string;
  endTime: string;
}

export interface TermCalendar {
  /** YYYY-MM-DD, inclusive. */
  startsOn: string;
  endsOn: string;
  /** Days without classes, YYYY-MM-DD. */
  exceptions: string[];
  /** IANA time zone of the slot times. */
  timeZone: string;
}

export interface Occurrence {
  slotId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface OccurrencePlan {
  occurrences: Occurrence[];
  /** Occurrences dropped because they fall on a day without classes. */
  skippedHolidays: number;
}

/**
 * Every lecture of the term: each slot on each matching weekday, converted
 * from local time to UTC (so daylight-saving changes are handled), except on
 * days without classes.
 */
export function planOccurrences(
  calendar: TermCalendar,
  slots: WeeklySlot[],
): OccurrencePlan {
  const zone = calendar.timeZone;
  const exceptions = new Set(calendar.exceptions);
  const last = DateTime.fromISO(calendar.endsOn, { zone });
  const occurrences: Occurrence[] = [];
  let skippedHolidays = 0;

  for (
    let day = DateTime.fromISO(calendar.startsOn, { zone });
    day <= last;
    day = day.plus({ days: 1 })
  ) {
    for (const slot of slots.filter((s) => s.dayOfWeek === day.weekday)) {
      if (exceptions.has(day.toISODate() as string)) {
        skippedHolidays++;
        continue;
      }
      occurrences.push({
        slotId: slot.id,
        startsAt: atLocalTime(day, slot.startTime),
        endsAt: atLocalTime(day, slot.endTime),
      });
    }
  }
  return { occurrences, skippedHolidays };
}

function atLocalTime(day: DateTime, time: string): Date {
  const [hour, minute] = time.split(':').map(Number);
  return day
    .set({ hour, minute, second: 0, millisecond: 0 })
    .toUTC()
    .toJSDate();
}

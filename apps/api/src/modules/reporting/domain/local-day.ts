import { DateTime } from 'luxon';

/** The calendar day containing `now` in the given zone, as [from, to) in UTC. */
export function localDay(
  now: Date,
  timeZone: string,
): { date: string; from: Date; to: Date } {
  const start = DateTime.fromJSDate(now, { zone: timeZone }).startOf('day');
  return {
    date: start.toISODate() as string,
    from: start.toUTC().toJSDate(),
    to: start.plus({ days: 1 }).toUTC().toJSDate(),
  };
}

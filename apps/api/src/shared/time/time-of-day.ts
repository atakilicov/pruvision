/** Times of day (`@db.Time`) travel as `HH:mm` and are stored on 1970-01-01 UTC. */
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseTimeOfDay(value: string): Date {
  return new Date(`1970-01-01T${value}:00.000Z`);
}

export function formatTimeOfDay(date: Date): string {
  return date.toISOString().slice(11, 16);
}

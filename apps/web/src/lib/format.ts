/** Institution time zone; the API does not expose it to the panel yet (InstitutionSettings.timeZone). */
export const TIME_ZONE = 'Europe/Istanbul';
const LOCALE = 'en-GB';

export function formatNumber(value: number): string {
  return value.toLocaleString(LOCALE);
}

export function formatLongDate(date: Date): string {
  return date.toLocaleDateString(LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TIME_ZONE,
  });
}

export function formatTime(date: Date | string): string {
  return new Date(date).toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
}

/** "now", "4 min ago", "3 h ago", or the date for older values. */
export function formatSince(value: string | null, now = new Date()): string {
  if (!value) return 'never';
  const seconds = Math.round((now.getTime() - Date.parse(value)) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(value).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', timeZone: TIME_ZONE });
}

/** Start and end of today in the institution's time zone, as UTC instants. */
export function todayRange(now = new Date()): { from: Date; to: Date } {
  const day = now.toLocaleDateString('en-CA', { timeZone: TIME_ZONE }); // YYYY-MM-DD
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, timeZoneName: 'longOffset' })
    .formatToParts(now)
    .find((part) => part.type === 'timeZoneName')
    ?.value.replace('GMT', '');
  const from = new Date(`${day}T00:00:00${offset || 'Z'}`);
  return { from, to: new Date(from.getTime() + 86_400_000) };
}

export function greeting(now = new Date()): string {
  const hour = Number(
    now.toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: TIME_ZONE }),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "24 Oct 2026, 17:05" in the institution's time zone. */
export function formatDateTime(value: Date | string): string {
  return new Date(value).toLocaleString(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
}

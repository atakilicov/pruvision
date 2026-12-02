// Display formatting. Times come from the API in UTC and are shown in the
// phone's time zone, which for students and instructors is the institution's.

const LOCALE = 'en-GB';

export function time(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}

export function timeRange(from: string, to: string): string {
  return `${time(from)} – ${time(to)}`;
}

/** "14 October" */
export function day(iso: string | Date): string {
  return new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' });
}

/** "14 Oct" */
export function shortDay(iso: string | Date): string {
  return new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
}

/** "Wednesday, 14 October" */
export function longDay(iso: string | Date): string {
  return new Date(iso).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function weekday(iso: string | Date, style: 'long' | 'short' = 'long'): string {
  return new Date(iso).toLocaleDateString(LOCALE, { weekday: style });
}

export function percent(ratio: number | null | undefined): string {
  return ratio === null || ratio === undefined ? '—' : `${Math.round(ratio * 100)}%`;
}

/** "06:12" for a countdown. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

/** Monday 00:00 of the week containing `d`. */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const offset = (x.getDay() + 6) % 7;
  return addDays(x, -offset);
}

export function sameDay(a: string | Date, b: string | Date): boolean {
  return startOfDay(new Date(a)).getTime() === startOfDay(new Date(b)).getTime();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('tr-TR') ?? '')
    .join('');
}

/** "Good morning" … by the phone's clock. */
export function greeting(d: Date): string {
  const h = d.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** "45 min", "1 h 30 min", "2 h". */
export function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** When something starts, seen from `now`: "in 12 min", "in 2 h 5 min", "tomorrow 09:00", "Tue 09:00". */
export function startsIn(iso: string, now: number): string {
  const at = new Date(iso);
  const ms = at.getTime() - now;
  if (ms <= 0) return 'now';
  if (sameDay(at, new Date(now))) return `in ${duration(ms)}`;
  if (sameDay(at, addDays(new Date(now), 1))) return `tomorrow ${time(at)}`;
  return `${weekday(at, 'short')} ${time(at)}`;
}

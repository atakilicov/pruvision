// Android: wake-up alarms at each session and the foreground service that
// records attendance while the app is closed (modules/attendance-background).
// On iOS the native module is absent and these do nothing.

import BackgroundAttendance from '@modules/attendance-background';

import type { ClassSession } from '@/lib/api/queries';

import { wakeUps } from './matching';

/**
 * The service's 5-second beat. JS timers advance on display frames and stand
 * still with the screen off, so background work steps on this instead.
 */
export function onBeat(listener: () => void): { remove(): void } | null {
  return BackgroundAttendance?.addListener('onTick', listener) ?? null;
}

/** Resolves on the next beat (only while the service runs). */
export function nextBeat(): Promise<void> {
  return new Promise((resolve) => {
    const sub = onBeat(() => {
      sub?.remove();
      resolve();
    });
    if (!sub) resolve();
  });
}

export function scheduleWakeUps(sessions: ClassSession[]) {
  BackgroundAttendance?.scheduleSessions(wakeUps(sessions, Date.now()));
}

export function cancelWakeUps() {
  BackgroundAttendance?.clearSessions();
}

/**
 * Called when the app leaves the screen. During a session, or ten minutes
 * before one, a foreground service keeps recording until it is over.
 */
export function keepRecording(sessions: ClassSession[], now = Date.now()): boolean {
  if (!BackgroundAttendance) return false;
  const next = wakeUps(sessions, now).find((w) => w.startsAt - 10 * 60_000 <= now && now < w.endsAt);
  return next ? BackgroundAttendance.startService(next.title, next.endsAt) : false;
}

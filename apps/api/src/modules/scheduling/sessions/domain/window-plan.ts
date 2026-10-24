/** A verification window; `index` starts at 1 (W1 … Wn in the UI). */
export interface PlannedWindow {
  index: number;
  startsAt: Date;
  endsAt: Date;
}

/** Splits [from, to) into `count` back-to-back windows of equal length. */
export function planWindows(
  from: Date,
  to: Date,
  count: number,
): PlannedWindow[] {
  const start = from.getTime();
  const length = to.getTime() - start;
  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    startsAt: new Date(start + Math.floor((i * length) / count)),
    endsAt: new Date(start + Math.floor(((i + 1) * length) / count)),
  }));
}

/**
 * After a pause (SCN-04): finished windows stay, the window in progress is
 * extended by the pause, and later windows move by the pause.
 */
export function shiftAfterPause(
  windows: PlannedWindow[],
  pausedAt: Date,
  pauseMs: number,
): PlannedWindow[] {
  return windows.map((w) => {
    if (w.endsAt <= pausedAt) return w;
    const endsAt = new Date(w.endsAt.getTime() + pauseMs);
    if (w.startsAt < pausedAt) return { ...w, endsAt };
    return { ...w, startsAt: new Date(w.startsAt.getTime() + pauseMs), endsAt };
  });
}

/** When a session ends early: the window in progress is cut, later ones are dropped. */
export function truncateAt(
  windows: PlannedWindow[],
  cutoff: Date,
): PlannedWindow[] {
  return windows
    .filter((w) => w.startsAt < cutoff)
    .map((w) => (w.endsAt > cutoff ? { ...w, endsAt: cutoff } : w));
}

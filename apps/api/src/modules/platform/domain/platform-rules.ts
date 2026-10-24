/** "Işık Üniversitesi" → "isik-universitesi" (institution short name). */
export function slugify(name: string): string {
  return (
    name
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'institution'
  );
}

/** Semantic version as the firmware reports it, e.g. 1.2.0 or 1.2.1-rc1. */
export const FIRMWARE_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

export type RolloutStatus =
  'PENDING' | 'DOWNLOADING' | 'SUCCEEDED' | 'ROLLED_BACK' | 'FAILED';

/**
 * A device report moves a target forward; a final result is never undone by a
 * late progress message (at-least-once delivery).
 */
export function nextRolloutStatus(
  current: RolloutStatus,
  report: { result?: 'SUCCEEDED' | 'ROLLED_BACK' | 'FAILED' },
): RolloutStatus {
  if (current !== 'PENDING' && current !== 'DOWNLOADING') return current;
  return report.result ?? 'DOWNLOADING';
}

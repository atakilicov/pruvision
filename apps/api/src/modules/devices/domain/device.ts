import { createHash } from 'node:crypto';

/** Fig. 12 states reported by the device (plus DECOMMISSIONED, set by the backend). */
export const MASTER_STATES = [
  'PROVISIONING',
  'CONNECTING',
  'CONFIG_SYNC',
  'READY',
  'BROADCASTING',
  'OFFLINE_OPERATION',
  'SAFE_HOLD',
  'DECOMMISSIONED',
] as const;
export type MasterState = (typeof MASTER_STATES)[number];

export function isReportableState(
  value: unknown,
): value is Exclude<MasterState, 'DECOMMISSIONED'> {
  return (
    typeof value === 'string' &&
    value !== 'DECOMMISSIONED' &&
    MASTER_STATES.includes(value as MasterState)
  );
}

/** UC-14: the code shown on the device display is valid for 15 minutes. */
export const ENROLMENT_TTL_MINUTES = 15;
/** After the claim, the device can fetch its certificate for this long. */
export const CERTIFICATE_PICKUP_MINUTES = 60;

/** 8 characters of Crockford base32 (no I, L, O, U), shown e.g. as "K7Q2-M9XD". */
export const PAIRING_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export function normalisePairingCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

/** Stored instead of the code; the serial number acts as salt. */
export function hashPairingCode(serialNumber: string, code: string): string {
  return createHash('sha256')
    .update(`${serialNumber}:${normalisePairingCode(code)}`)
    .digest('hex');
}

/** UC-15 2a: silent for longer than the institution's limit. */
export function isOverdue(
  lastContact: Date,
  now: Date,
  limitMinutes: number,
): boolean {
  return now.getTime() - lastContact.getTime() > limitMinutes * 60_000;
}

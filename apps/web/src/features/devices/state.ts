type Tone = 'green' | 'blue' | 'orange' | 'red' | 'gray';

/** How a reported Physical Master state (Fig. 12) is shown in W07/W08. */
export const DEVICE_STATES: Record<string, { label: string; tone: Tone; description: string }> = {
  PROVISIONING: {
    label: 'Provisioning',
    tone: 'gray',
    description: 'Waiting to be registered with the pairing code on its display.',
  },
  CONNECTING: {
    label: 'Connecting',
    tone: 'gray',
    description: 'Registered. It collects its certificate and connects to the server.',
  },
  CONFIG_SYNC: {
    label: 'Synchronising',
    tone: 'gray',
    description: 'Loading its schedule, configuration and time.',
  },
  READY: {
    label: 'Ready',
    tone: 'green',
    description: 'Connected with reliable time, waiting for the next session.',
  },
  BROADCASTING: {
    label: 'Broadcasting',
    tone: 'blue',
    description: 'A verification window is open: phones in the room record evidence now.',
  },
  OFFLINE_OPERATION: {
    label: 'Offline Operation',
    tone: 'orange',
    description:
      'No server connection. It follows the schedule it already has; evidence is synchronised later.',
  },
  SAFE_HOLD: {
    label: 'Safe Hold',
    tone: 'red',
    description:
      'No reliable time or configuration, so it broadcasts nothing. Instructors can use Mobile Master meanwhile.',
  },
};

export function deviceState(state: string) {
  return DEVICE_STATES[state] ?? { label: state, tone: 'gray' as const, description: '' };
}

/** Onboarding steps (UC-14): the wizard shows 1–3, the device's setup page 4. */
export const SETUP_STEPS = ['Power on', 'Pairing code', 'Room', 'Connect'];

/** States in which the device has finished its first start (onboarding step 4). */
export const IN_SERVICE = ['READY', 'BROADCASTING', 'OFFLINE_OPERATION'];

export const ALERTS: Record<string, string> = {
  SAFE_HOLD: 'Safe Hold: no reliable time',
  DEVICE_OFFLINE: 'Not reporting',
  OTA_FAILED: 'Firmware update failed',
};

export const TIME_SOURCES: Record<string, string> = {
  SNTP: 'Network time (SNTP)',
  RTC: 'Battery clock (RTC)',
  NONE: 'None: no reliable time',
};

export const COMMANDS: Record<string, string> = {
  RESYNC: 'Re-sync',
  REBOOT: 'Restart',
  IDENTIFY: 'Find device',
  IDENTIFY_STOP: 'Stop flashing',
  SESSION_PAUSE: 'Pause session',
  SESSION_RESUME: 'Resume session',
  SESSION_END: 'End session',
};

/** A sent command without an answer for this long is shown as unanswered. */
const ANSWER_WITHIN_MS = 2 * 60_000;

export function commandStatus(
  command: { status: string; error: string | null; createdAt: string },
  now: Date,
): { label: string; tone: Tone } {
  switch (command.status) {
    case 'ACKNOWLEDGED':
      return { label: 'Done', tone: 'green' };
    case 'FAILED':
      return { label: `Rejected${command.error ? `: ${command.error}` : ''}`, tone: 'red' };
    case 'EXPIRED':
      return { label: 'Expired', tone: 'gray' };
    case 'PENDING':
      return { label: 'Queued', tone: 'gray' };
    default:
      return now.getTime() - Date.parse(command.createdAt) > ANSWER_WITHIN_MS
        ? { label: 'No answer', tone: 'orange' }
        : { label: 'Waiting for answer', tone: 'blue' };
  }
}

/** Serial numbers as the API accepts them (device-protocol §1). */
export const SERIAL_PATTERN = /^[A-Z0-9][A-Z0-9-]{3,39}$/;

/** "k7q2-m9xd", "K7Q2 M9XD" → "K7Q2M9XD". */
export function normalisePairingCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

/** Why a pairing code cannot be right, or null. Crockford base32 has no I, L, O or U. */
export function pairingCodeProblem(code: string): string | null {
  const normalised = normalisePairingCode(code);
  if (normalised.length === 0) return 'Enter the code shown on the display.';
  if (normalised.length !== 8)
    return 'The pairing code has 8 characters, e.g. K7Q2-M9XD (the dash is optional).';
  if (/[ILOU]/.test(normalised)) return 'The code never contains I, L, O or U. Check for 1 and 0.';
  if (!/^[0-9A-Z]{8}$/.test(normalised)) return 'Use only the letters and digits shown on the display.';
  return null;
}

/** The device still flashes: the latest find-device request is younger than 30 s and not stopped or refused. */
export function isIdentifying(
  commands: { type: string; status: string; sentAt: string | null; createdAt: string }[],
  now: Date,
): boolean {
  const latest = commands.find((c) => c.type === 'IDENTIFY' || c.type === 'IDENTIFY_STOP');
  if (!latest || latest.type !== 'IDENTIFY' || latest.status === 'FAILED') return false;
  return now.getTime() - Date.parse(latest.sentAt ?? latest.createdAt) < 30_000;
}

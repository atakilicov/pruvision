import type { Schema } from '@pruvision/contracts';
import { formatTime } from '@/lib/format';
import type { DisplayFace, DisplayScreen, Glyph } from './faces';

// What one Physical Master's display shows, as far as the panel can tell: the
// firmware's screen for its reported state (spec §6.3, Fig. 12), filled from the
// device, its room's sessions today and the live counts. The device does not send
// its screen; anything the API does not have leaves its slot empty (spec §7.3).

type Device = Schema<'DeviceResponse'>;
type Session = Schema<'SessionResponse'>;

/** The firmware's strings (spec §7.1); the screen speaks the device's display language. */
const STRINGS = {
  connecting: ['Connecting to server', 'Sunucuya bağlanıyor'],
  scheduleSync: ['Loading schedule', 'Program alınıyor'],
  readyNone: ['No classes left today', 'Bugün ders kalmadı'],
  readyNext: ['Next class', 'Sıradaki ders'],
  until: ['until {t}', 'bitiş {t}'],
  nextCheck: ['Next check', 'Sonraki yoklama'],
  safeTitle: ['Attendance on hold', 'Yoklama alınamıyor'],
  safeHint: ['Tell the instructor', 'Eğitmene bildirin'],
  pairLabel: ['Pairing code', 'Eşleştirme kodu'],
  wifi: ['Connecting to Wi-Fi', "Wi-Fi'ye bağlanıyor"],
  noWifi: ['No Wi-Fi', 'Wi-Fi yok'],
  retrying: ['Retrying…', 'Yeniden deneniyor…'],
  setUpUsb: ['Set up in the panel', 'Panelden ayarlayın'],
} as const;

type Lang = 0 | 1;

function say(key: keyof typeof STRINGS, lang: Lang, time?: string) {
  return STRINGS[key][lang].replace('{t}', time ?? '');
}

const BUSY_RING = { kind: 'spinner', tone: 'white' } as const;
const busy = (icon: Glyph['icon'], title: string): DisplayFace => ({
  template: 'symbol',
  ring: BUSY_RING,
  disc: { tone: 'busy', glyph: { icon, weight: 'bold', tone: 'white' } },
  title,
});

/** Screen 04, before registration: the code the admin types into the wizard. */
export function pairingScreen({
  code,
  serial,
  lang = 0,
}: {
  code: string;
  serial: string;
  lang?: Lang;
}): DisplayScreen {
  const plain = code.replace(/-/g, '');
  return {
    face: {
      template: 'pairing',
      ring: { kind: 'progress', tone: 'indigo', value: 0.72 },
      label: say('pairLabel', lang),
      code: plain,
      caption: serial,
    },
    text: `Display: pairing code ${plain.slice(0, 4)}-${plain.slice(4)}, serial ${serial}.`,
  };
}

/**
 * Screens 02a–02c and 06a as the device reports them over USB: joining its
 * network, failing to (retrying, or none set yet), then reaching the server.
 */
export function networkScreen({
  ssid,
  connected,
  problem,
  serial,
  lang = 0,
}: {
  ssid: string | null;
  connected: boolean;
  problem: string | null;
  serial: string;
  lang?: Lang;
}): DisplayScreen {
  if (connected)
    return { face: busy('cloud', say('connecting', lang)), text: 'Display: connecting to the server.' };
  if (!ssid || problem === 'NO_NETWORK') {
    return {
      face: {
        template: 'symbol',
        ring: { kind: 'full', tone: 'orange' },
        disc: { tone: 'orange', glyph: { icon: 'wifi-slash', weight: 'bold', tone: 'white' } },
        title: say('noWifi', lang),
        sub: say('setUpUsb', lang),
        caption: serial,
      },
      text: 'Display: no Wi-Fi, set it up in the panel.',
    };
  }
  if (problem) {
    return {
      face: {
        template: 'symbol',
        ring: { kind: 'spinner', tone: 'orange' },
        disc: { tone: 'orange', glyph: { icon: 'wifi-slash', weight: 'bold', tone: 'white' } },
        title: say('noWifi', lang),
        sub: say('retrying', lang),
        caption: ssid,
      },
      text: `Display: no Wi-Fi, retrying ${ssid}.`,
    };
  }
  return { face: busy('wifi-high', say('wifi', lang)), text: `Display: connecting to ${ssid}.` };
}

export interface DeviceDisplayInput {
  device: Device;
  now: Date;
  /** The room's sessions today that are not cancelled, in any order. */
  sessions?: Session[];
  /** Students with evidence in the open window, and enrolled. */
  live?: { present: number; enrolled: number } | null;
  instructor?: string | null;
  /** The admin's find-device request is running: the face flashes white. */
  identifying?: boolean;
}

export function deviceScreen(input: DeviceDisplayInput): DisplayScreen {
  const screen = stateScreen(input);
  if (!input.identifying) return screen;
  return {
    face: { template: 'identify', serial: input.device.serialNumber, base: screen.face },
    text: `${screen.text} It flashes white so you can find it.`,
  };
}

function stateScreen({
  device,
  now,
  sessions: all = [],
  live,
  instructor,
}: DeviceDisplayInput): DisplayScreen {
  const lang: Lang = device.config?.locale === 'TR' ? 1 : 0;
  const room = device.roomName ?? undefined;
  const at = now.getTime();
  const starts = (s: { startsAt: string }) => Date.parse(s.startsAt);
  const ends = (s: { endsAt: string }) => Date.parse(s.endsAt);
  // Mobile Master sessions are broadcast by the instructor's phone, not by this device.
  const sessions = all.filter((s) => s.masterType === 'PHYSICAL');

  // The session on now in the room and its windows; else the next class today.
  const running = sessions.find(
    (s) => s.state !== 'ENDED' && s.state !== 'CANCELLED' && starts(s) <= at && at < ends(s),
  );
  const open = running?.windows.find((w) => starts(w) <= at && at < ends(w));
  const nextWindow = running?.windows.find((w) => starts(w) > at);
  const nextClass = sessions
    .filter((s) => s.state === 'SCHEDULED' && starts(s) > at)
    .sort((a, b) => starts(a) - starts(b))[0];

  const windowFace = (offline: boolean): DisplayScreen | null => {
    if (!running || !open) return null;
    const length = ends(open) - starts(open);
    const count = live ? `${live.present}/${live.enrolled}` : undefined;
    return {
      face: {
        template: 'window',
        ring: { kind: 'progress', tone: 'blue', value: length > 0 ? (ends(open) - at) / length : 0 },
        top: offline
          ? { icon: 'cloud-slash', weight: 'bold', tone: 'orange' }
          : { icon: 'broadcast', weight: 'bold', tone: 'blue' },
        count,
        code: running.courseCode,
        title: running.courseTitle,
        instructor: instructor ?? undefined,
        windows: { count: running.windows.length, current: open.index },
      },
      text:
        `Display: ${running.courseCode}, window ${open.index} of ${running.windows.length} on air until ${formatTime(open.endsAt)}` +
        `${live ? `, ${live.present} of ${live.enrolled} students recorded` : ''}${offline ? ', without a server connection' : ''}.`,
    };
  };

  const readyFace = (offline: boolean): DisplayScreen => {
    const crownGlyph: Glyph = offline
      ? { icon: 'cloud-slash', weight: 'bold', tone: 'orange' }
      : { icon: 'check-circle', weight: 'fill', tone: 'green' };
    const where = offline ? ', working without a server connection' : '';
    if (running && nextWindow)
      return {
        face: {
          template: 'number',
          ring: { kind: 'progress', tone: 'blue', value: 0 },
          label: { text: say('nextCheck', lang), tone: 'blue' },
          number: formatTime(nextWindow.startsAt),
          title: running.courseCode,
          caption: room,
          windows: { count: running.windows.length, current: nextWindow.index, outlined: true },
        },
        text: `Display: ${running.courseCode} is running; the next check starts at ${formatTime(nextWindow.startsAt)}${where}.`,
      };
    if (nextClass)
      return {
        face: {
          template: 'number',
          ring: { kind: 'full', tone: 'green' },
          crown: { glyph: crownGlyph, text: room },
          label: { text: say('readyNext', lang), tone: 'green' },
          number: formatTime(nextClass.startsAt),
          title: nextClass.courseCode,
          caption: say('until', lang, formatTime(nextClass.endsAt)),
        },
        text: `Display: ready, next class ${nextClass.courseCode} at ${formatTime(nextClass.startsAt)}${where}.`,
      };
    return {
      face: {
        template: 'symbol',
        ring: { kind: 'full', tone: 'green' },
        crown: room,
        disc: { tone: 'green', glyph: { icon: 'calendar-check', weight: 'bold', tone: 'white' }, offline },
        title: say('readyNone', lang),
        caption: formatTime(now),
      },
      text: `Display: ready, no classes left today${room ? ` in ${room}` : ''}${where}.`,
    };
  };

  // Not reporting: it keeps to the schedule it has (device-protocol §4); never contacted: it is connecting.
  if (!device.online) {
    if (device.lastSeenAt === null)
      return { face: busy('cloud', say('connecting', lang)), text: 'Display: connecting to the server.' };
    if (device.state !== 'SAFE_HOLD') return windowFace(true) ?? readyFace(true);
  }
  switch (device.state) {
    case 'SAFE_HOLD':
      return {
        face: {
          template: 'symbol',
          ring: { kind: 'full', tone: 'red' },
          crown: room,
          disc: {
            tone: 'red',
            glyph: { icon: 'warning-octagon', weight: 'fill', tone: 'white' },
            breathing: true,
          },
          title: say('safeTitle', lang),
          sub: say('safeHint', lang),
          caption: device.serialNumber,
        },
        text: 'Display: Safe Hold, attendance on hold; it asks students to tell the instructor.',
      };
    case 'CONFIG_SYNC':
      return {
        face: busy('calendar-dots', say('scheduleSync', lang)),
        text: 'Display: loading its schedule.',
      };
    case 'PROVISIONING':
    case 'CONNECTING':
      return { face: busy('cloud', say('connecting', lang)), text: 'Display: connecting to the server.' };
    case 'BROADCASTING':
      return windowFace(false) ?? readyFace(false);
    case 'READY':
      return readyFace(false);
    case 'OFFLINE_OPERATION':
      return windowFace(true) ?? readyFace(true);
    default:
      return { face: busy('cloud', device.state), text: `Display: ${device.state}.` };
  }
}

// What the Physical Master's round display shows, as data. The templates, slots and
// colours are the firmware's (firmware/design/round-ui-spec.md, §6); draw.ts paints
// them for the 3D model's screen and for the small 2D displays alike.

export type DisplayTone = 'blue' | 'green' | 'orange' | 'red' | 'indigo';

/** Phosphor 2.1.2 code points in the display's icon fonts (spec §5). */
export const ICONS = {
  broadcast: 0xe0f2,
  'wifi-high': 0xe4ea,
  'wifi-slash': 0xe4f2,
  'clock-clockwise': 0xe19e,
  cloud: 0xe1aa,
  'cloud-slash': 0xe1b6,
  'calendar-dots': 0xe7b4,
  'calendar-check': 0xe712,
  'check-circle': 0xe184,
  'link-break': 0xe2e4,
  'warning-octagon': 0xe4e4,
  'x-circle': 0xe4f8,
  'download-simple': 0xe20c,
  'arrow-clockwise': 0xe036,
  'hand-waving': 0xe580,
} as const;

export type DisplayIcon = keyof typeof ICONS;

export interface Glyph {
  icon: DisplayIcon;
  weight: 'bold' | 'fill';
  tone: DisplayTone | 'white' | 'black';
}

/** The ring along the edge: what the device is doing (spec §1). */
export type Ring =
  | { kind: 'none' }
  /** A steady state. */
  | { kind: 'full'; tone: DisplayTone }
  /** A share drawn clockwise from the top: countdown, progress, the fleet online. */
  | { kind: 'progress'; tone: DisplayTone; value: number }
  /** Busy: a short arc turning; white on a neutral track, or a tone on its own track. */
  | { kind: 'spinner'; tone: DisplayTone | 'white' };

/** The windows of a session as dots along the ring; `outlined` marks the next one (screen 11). */
export interface WindowDots {
  count: number;
  current: number;
  outlined?: boolean;
}

export type DisplayFace =
  | BootFace
  /** Template A: a symbol in a disc, with up to four short lines. */
  | {
      template: 'symbol';
      ring: Ring;
      crown?: string;
      disc: {
        tone: DisplayTone | 'busy';
        glyph: Glyph;
        breathing?: boolean;
        ripple?: boolean;
        /** The orange cloud-slash badge: no server connection (spec §6.1). */
        offline?: boolean;
      };
      title?: string;
      sub?: string;
      caption?: string;
    }
  /** Template B: a number is the message (a start time, a share). */
  | {
      template: 'number';
      ring: Ring;
      crown?: { glyph?: Glyph; text?: string };
      label?: { text: string; tone: DisplayTone };
      number: string;
      title?: string;
      caption?: string;
      windows?: WindowDots;
    }
  /** Template C: the pairing code in two groups of four. */
  | { template: 'pairing'; ring: Ring; label: string; code: string; caption?: string }
  /** Screen 09: a verification window on air. */
  | {
      template: 'window';
      ring: Ring;
      top: Glyph;
      count?: string;
      code: string;
      title?: string;
      instructor?: string;
      windows: WindowDots;
    }
  /** Screen 15c: the whole face turns white with a waving hand, alternating with `base` at 1 Hz. */
  | { template: 'identify'; serial: string; base: DisplayFace };

/** Screen 01: the PRUVISION mark and wordmark while the device starts. */
export type BootFace = { template: 'boot'; ring: Ring; version?: string };

/** A face and the same information as text, for the page (the canvas is decorative). */
export interface DisplayScreen {
  face: DisplayFace;
  text: string;
}

export interface FleetFigures {
  total: number;
  online: number;
  safeHold: number;
  /** Sessions running now (institution panel). */
  live?: number;
  /** Institutions with devices (platform console, which shows no attendance). */
  institutions?: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The small device's link name: where it leads and the fleet's state. */
export function fleetLabel(f: FleetFigures | null): string {
  if (!f) return 'Physical Masters';
  if (f.total === 0) return 'Physical Masters: none registered';
  return `Physical Masters: ${f.online} of ${f.total} online${f.safeHold > 0 ? `, ${f.safeHold} in Safe Hold` : ''}`;
}

/** When the figures could not be read: the shell still shows the device, without numbers. */
export const FLEET_UNKNOWN: DisplayScreen = {
  face: {
    template: 'number',
    ring: { kind: 'spinner', tone: 'white' },
    crown: { text: 'Fleet' },
    number: '–',
    caption: 'Not available',
  },
  text: 'The state of the Physical Masters is not available right now.',
};

/**
 * The fleet as one screen, a web-only face in the display's language: the ring is
 * the share online, coloured by the worst state (Safe Hold red, offline orange,
 * else green); the number is online/total, the caption what is going on.
 */
export function fleetScreen(f: FleetFigures): DisplayScreen {
  const offline = f.total - f.online;
  const tone: DisplayTone = f.safeHold > 0 ? 'red' : offline > 0 ? 'orange' : 'green';
  const glyph: Glyph =
    tone === 'red'
      ? { icon: 'warning-octagon', weight: 'fill', tone }
      : tone === 'orange'
        ? { icon: 'cloud-slash', weight: 'bold', tone }
        : { icon: 'check-circle', weight: 'fill', tone };
  const caption =
    f.live !== undefined
      ? f.live === 0
        ? 'No live sessions'
        : plural(f.live, 'live session', 'live sessions')
      : f.institutions !== undefined
        ? plural(f.institutions, 'institution', 'institutions')
        : undefined;

  if (f.total === 0) {
    return {
      face: {
        template: 'number',
        ring: { kind: 'progress', tone: 'green', value: 0 },
        crown: { text: 'Fleet' },
        number: '0',
        title: 'devices',
        caption: 'None registered yet',
      },
      text: 'No Physical Masters registered yet.',
    };
  }
  const state =
    f.safeHold > 0 ? `${f.safeHold} in Safe Hold` : offline > 0 ? `${offline} offline` : 'All online';
  const details = [f.safeHold > 0 && `${f.safeHold} in Safe Hold`, offline > 0 && `${offline} not reporting`]
    .filter(Boolean)
    .join(', ');
  return {
    face: {
      template: 'number',
      ring: { kind: 'progress', tone, value: f.online / f.total },
      crown: { glyph, text: 'Fleet' },
      label: { text: state, tone },
      number: `${f.online}/${f.total}`,
      title: 'online',
      caption,
    },
    text: `${f.online} of ${f.total} Physical Masters online${details ? ` (${details})` : ''}.${caption ? ` ${caption}.` : ''}`,
  };
}

/** The starting screen (01) with its white spinner: the panel's sign-in shows the device starting. */
export const BOOT_SCREEN: DisplayScreen = {
  face: { template: 'boot', ring: { kind: 'spinner', tone: 'white' } },
  text: 'A Physical Master starting up, the PRUVISION mark on its round display.',
};

// Setup over USB (device-protocol.md §1.1): one JSON object per line. The device
// answers on the same port as its log, prefixed with "@pv ".

/** `info`: what the device knows about itself. */
export interface UsbInfo {
  serial: string;
  firmware: string;
  hwRevision: string;
  wifi: {
    ssid: string | null;
    connected: boolean;
    ip: string | null;
    rssi?: number;
    /** Why it is not connected: NO_NETWORK, NO_AP_FOUND, AUTH_FAILED, OTHER. */
    problem: string | null;
  };
  server: { apiUrl: string | null; mqttHost: string | null };
  /** Set once an admin registered the device. */
  deviceId: string | null;
  /** The code on the display while it waits for registration. */
  pairingCode: string | null;
  /** Fig. 12 state once registered and started, e.g. READY. */
  state: string | null;
  brokerConnected: boolean;
  timeReliable: boolean;
  windowOpen: boolean;
}

export interface UsbNetwork {
  ssid: string;
  rssi: number;
  secure: boolean;
}

export interface UsbSettings {
  ssid: string;
  /** Omitted: keep the stored one (same network only). */
  password?: string;
  apiUrl: string;
  mqttHost: string;
}

export type UsbRequest = { cmd: 'info' } | { cmd: 'scan' } | ({ cmd: 'set' } & UsbSettings);

export type UsbMessage =
  | ({ type: 'info'; id?: number } & UsbInfo)
  | { type: 'scan'; id?: number; networks: UsbNetwork[] }
  | { type: 'saved'; id?: number }
  | { type: 'error'; id?: number; error: string };

const PREFIX = '@pv {';

/**
 * Splits what arrived so far into complete lines and takes the device's
 * messages out of them; the unfinished last line is kept for the next chunk.
 * A message may start in the middle of a log line.
 */
export function takeMessages(buffer: string): { messages: UsbMessage[]; rest: string } {
  const lines = buffer.split(/\r?\n/);
  const rest = lines.pop() ?? '';
  const messages: UsbMessage[] = [];
  for (const line of lines) {
    const at = line.indexOf(PREFIX);
    if (at < 0) continue;
    try {
      messages.push(JSON.parse(line.slice(at + PREFIX.length - 1)) as UsbMessage);
    } catch {
      // A line cut by the log; the request times out and is asked again.
    }
  }
  return { messages, rest };
}

/** Errors the device answers with, as the admin should read them. */
export const USB_ERRORS: Record<string, string> = {
  SSID_INVALID: 'Enter the network name.',
  PASSWORD_INVALID: 'A Wi-Fi password has 8 to 63 characters; leave it empty for an open network.',
  API_URL_INVALID: 'The server address must start with http:// or https://.',
  MQTT_HOST_INVALID: 'The broker address is too long.',
  WINDOW_OPEN: 'A verification window is being broadcast. Try again when it has ended.',
  STORAGE_FAILED: 'The device could not store the settings. Restart it and try again.',
  SCAN_FAILED: 'The device could not scan for networks. Try again.',
};

/** Why the device is not on its Wi-Fi network: a short status and, where it helps, what to check. */
export function wifiProblem(info: UsbInfo): { status: string; hint?: string } | null {
  const ssid = info.wifi.ssid;
  switch (info.wifi.problem) {
    case null:
      return null;
    case 'NO_NETWORK':
      return { status: 'No network set' };
    case 'NO_AP_FOUND':
      return {
        status: `Cannot find “${ssid}”`,
        hint: `The device cannot see “${ssid}”. Check the name, and that the network is 2.4 GHz and in range.`,
      };
    case 'AUTH_FAILED':
      return { status: `Wrong password for “${ssid}”` };
    default:
      return { status: `Cannot join “${ssid}”` };
  }
}

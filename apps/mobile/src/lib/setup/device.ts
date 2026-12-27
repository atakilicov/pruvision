// The Bluetooth connection to a Physical Master in setup (protocol.ts).

import { Platform, type EventSubscription } from 'react-native';
import BleManager, { type Peripheral } from 'react-native-ble-manager';

import { scanner, startBle, bleState } from '@/lib/ble/manager';

import {
  FrameReader,
  SETUP_ANSWER,
  SETUP_REQUEST,
  SETUP_SERVICE,
  SetupCipher,
  toFrames,
  type SetupAnswer,
  type SetupCode,
  type SetupInfo,
  type SetupNetwork,
} from './protocol';

/** `code`: an error of the device (device-protocol §1.1) or one of ours. */
export class SetupError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const FIND_MS = 15_000;
const CONNECT_MS = 12_000;
const ANSWER_MS = { info: 5_000, scan: 25_000, set: 8_000 } as const;
/** Android asks for the MTU the device prefers; iOS negotiates it on its own. */
const MTU = 256;
const MIN_WRITE = 20;

type Request =
  | { cmd: 'info' }
  | { cmd: 'scan' }
  | { cmd: 'set'; ssid: string; password: string; apiUrl?: string; mqttHost?: string };

function within<T>(ms: number, code: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SetupError(code)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Scans until the device with this serial number advertises setup. */
async function find(serial: string): Promise<string> {
  let subscription: EventSubscription | undefined;
  scanner.claim('setup');
  try {
    const found = new Promise<string>((resolve) => {
      subscription = BleManager.onDiscoverPeripheral((p: Peripheral) => {
        if ((p.advertising?.localName ?? p.name) === serial) resolve(p.id);
      });
    });
    await BleManager.scan({ serviceUUIDs: [SETUP_SERVICE], allowDuplicates: true, seconds: 0 });
    return await within(FIND_MS, 'NOT_FOUND', found);
  } finally {
    subscription?.remove();
    await BleManager.stopScan().catch(() => undefined);
    scanner.release('setup');
  }
}

export class SetupDevice {
  private nextId = 1;
  private last: Promise<unknown> = Promise.resolve();
  private readonly reader = new FrameReader();
  private readonly waiting = new Map<number, { resolve: (a: SetupAnswer) => void; reject: (e: Error) => void }>();
  private subscriptions: EventSubscription[] = [];
  private closed = false;

  private constructor(
    private readonly peripheral: string,
    private readonly cipher: SetupCipher,
    private writeSize = MIN_WRITE,
  ) {}

  static async connect(code: SetupCode): Promise<SetupDevice> {
    if (!(await startBle())) throw new SetupError('NO_PERMISSION');
    const state = await bleState();
    if (state === 'unauthorized') throw new SetupError('NO_PERMISSION');
    if (state === 'off') throw new SetupError('BLUETOOTH_OFF');
    const cipher = await SetupCipher.create(code.key);
    const device = new SetupDevice(await find(code.serial), cipher);
    try {
      await within(CONNECT_MS, 'NOT_FOUND', device.open());
    } catch (error) {
      await device.close();
      throw error;
    }
    return device;
  }

  private async open() {
    const id = this.peripheral;
    this.subscriptions = [
      BleManager.onDisconnectPeripheral((e) => {
        if (e.peripheral === id) this.lose();
      }),
      BleManager.onDidUpdateValueForCharacteristic((e) => {
        if (e.peripheral === id && e.characteristic.toLowerCase() === SETUP_ANSWER) void this.receive(e.value);
      }),
    ];
    await BleManager.connect(id);
    await BleManager.retrieveServices(id, [SETUP_SERVICE]);
    // One write per frame: longer values would need a slower "long write".
    this.writeSize = Math.max(
      MIN_WRITE,
      Platform.OS === 'android'
        ? (await BleManager.requestMTU(id, MTU).catch(() => MIN_WRITE + 3)) - 3
        : await BleManager.getMaximumWriteValueLengthForWithoutResponse(id).catch(() => MIN_WRITE),
    );
    await BleManager.startNotification(id, SETUP_SERVICE, SETUP_ANSWER);
  }

  private async receive(frame: number[]) {
    const message = this.reader.push(frame);
    if (!message) return;
    try {
      const answer = await this.cipher.open(message);
      const request = answer.id === undefined ? undefined : this.waiting.get(answer.id);
      if (answer.id !== undefined) this.waiting.delete(answer.id);
      request?.resolve(answer);
    } catch {
      // Not from the device whose code was scanned; the request times out.
    }
  }

  private lose() {
    if (this.closed) return;
    this.closed = true;
    for (const { reject } of this.waiting.values()) reject(new SetupError('DISCONNECTED'));
    this.waiting.clear();
    for (const s of this.subscriptions) s.remove();
  }

  /** One request at a time, so an answer's timeout starts when its request is sent. */
  private request(body: Request): Promise<SetupAnswer> {
    const next = this.last.then(() => this.send(body));
    this.last = next.catch(() => undefined);
    return next;
  }

  private async send(body: Request): Promise<SetupAnswer> {
    if (this.closed) throw new SetupError('DISCONNECTED');
    const id = this.nextId++;
    const answer = new Promise<SetupAnswer>((resolve, reject) => this.waiting.set(id, { resolve, reject }));
    answer.catch(() => undefined); // it may lose while a frame is still being written
    try {
      for (const frame of toFrames(await this.cipher.seal({ ...body, id }), this.writeSize)) {
        await BleManager.write(this.peripheral, SETUP_SERVICE, SETUP_REQUEST, frame, frame.length);
      }
      const result = await within(ANSWER_MS[body.cmd], 'TIMEOUT', answer);
      if (result.type === 'error') throw new SetupError(result.error);
      return result;
    } catch (error) {
      if (error instanceof SetupError) throw error;
      throw new SetupError(this.closed ? 'DISCONNECTED' : 'WRITE_FAILED');
    } finally {
      this.waiting.delete(id);
    }
  }

  async info(): Promise<SetupInfo> {
    const answer = await this.request({ cmd: 'info' });
    if (answer.type !== 'info') throw new SetupError('UNEXPECTED');
    return answer;
  }

  /** The networks the device sees, strongest first; takes a few seconds. */
  async scan(): Promise<SetupNetwork[]> {
    const answer = await this.request({ cmd: 'scan' });
    if (answer.type !== 'scan') throw new SetupError('UNEXPECTED');
    return answer.networks;
  }

  /** Stores the network; the device switches to it right away and stays connected here. */
  async join(ssid: string, password: string, server?: { apiUrl: string }): Promise<void> {
    await this.request({ cmd: 'set', ssid, password, ...(server ? { apiUrl: server.apiUrl, mqttHost: '' } : {}) });
  }

  async close(): Promise<void> {
    this.lose();
    await BleManager.disconnect(this.peripheral).catch(() => undefined);
  }
}

const JOIN_MS = 40_000;
const JOIN_POLL_MS = 1_500;
/** Earlier failures may still belong to the previous network or to a first try. */
const JOIN_SETTLE_MS = 9_000;

/** Joins a network and waits until the device is online; throws AUTH_FAILED, NO_AP_FOUND or JOIN_TIMEOUT. */
export async function joinNetwork(
  device: Pick<SetupDevice, 'join' | 'info'>,
  target: { ssid: string; password: string; apiUrl?: string },
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<SetupInfo> {
  await device.join(target.ssid, target.password, target.apiUrl ? { apiUrl: target.apiUrl } : undefined);
  for (let waited = 0; waited < JOIN_MS; waited += JOIN_POLL_MS) {
    await sleep(JOIN_POLL_MS);
    const info = await device.info();
    if (info.wifi.connected && info.wifi.ssid === target.ssid) return info;
    const { problem } = info.wifi;
    if (waited >= JOIN_SETTLE_MS && (problem === 'AUTH_FAILED' || problem === 'NO_AP_FOUND')) {
      throw new SetupError(problem);
    }
  }
  throw new SetupError('JOIN_TIMEOUT');
}

const MESSAGES: Record<string, string> = {
  NO_PERMISSION: 'Allow Bluetooth for PRUVISION in the phone settings.',
  BLUETOOTH_OFF: 'Turn on Bluetooth and scan again.',
  NOT_FOUND: 'The device did not answer. Stay close to it and scan the code on its screen again.',
  DISCONNECTED: 'The connection to the device was lost. Scan the code on its screen again.',
  TIMEOUT: 'The device did not answer. Scan the code on its screen again.',
  AUTH_FAILED: 'The network did not accept the password.',
  NO_AP_FOUND: 'The device cannot find this network. It uses 2.4 GHz only.',
  JOIN_TIMEOUT: 'The device could not join this network.',
  PASSWORD_INVALID: 'A Wi-Fi password has 8 to 63 characters.',
  SCAN_FAILED: 'The device could not look for networks. Try again.',
  WINDOW_OPEN: 'The device is taking attendance now. Try again after this check.',
};

export function describeSetupError(error: unknown): string {
  return (error instanceof SetupError && MESSAGES[error.code]) || 'Something went wrong. Scan the code on the device again.';
}

/** The connection is gone: only a new code helps. */
export function needsNewCode(error: unknown): boolean {
  return !(error instanceof SetupError) || ['DISCONNECTED', 'TIMEOUT', 'WRITE_FAILED', 'UNEXPECTED'].includes(error.code);
}

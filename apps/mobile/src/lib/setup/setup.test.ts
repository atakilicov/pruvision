import BleManager from 'react-native-ble-manager';

import { SetupDevice, joinNetwork } from './device';
import { FrameReader, SETUP_ANSWER, parseSetupCode, toFrames, type SetupInfo } from './protocol';

// expo-crypto's AES on Node, with the same layout: nonce, ciphertext, tag.
jest.mock('expo-crypto', () => {
  const { webcrypto: node } = jest.requireActual<any>('node:crypto');
  const gcm = (iv: Uint8Array, additionalData: Uint8Array) => ({ name: 'AES-GCM', iv, additionalData, tagLength: 128 });
  return {
    AESEncryptionKey: {
      import: (bytes: Uint8Array) => node.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']),
    },
    AESSealedData: { fromCombined: (bytes: Uint8Array) => bytes },
    aesEncryptAsync: async (plain: Uint8Array, key: never, o: { additionalData: Uint8Array }) => {
      const iv = node.getRandomValues(new Uint8Array(12));
      const body = new Uint8Array(await node.subtle.encrypt(gcm(iv, o.additionalData), key, plain));
      return { combined: async () => Uint8Array.from([...iv, ...body]) };
    },
    aesDecryptAsync: async (sealed: Uint8Array, key: never, o: { additionalData: Uint8Array }) =>
      new Uint8Array(await node.subtle.decrypt(gcm(sealed.slice(0, 12), o.additionalData), key, sealed.slice(12))),
  };
});
jest.mock('react-native-ble-manager', () => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const on = (name: string) => (fn: (event: unknown) => void) => {
    listeners[name] = fn;
    return { remove: () => delete listeners[name] };
  };
  return {
    __esModule: true,
    default: {
      listeners,
      start: jest.fn(async () => undefined),
      checkState: jest.fn(async () => 'on'),
      scan: jest.fn(async () => {
        listeners.discover?.({ id: 'other', name: 'PM-S3-000000', advertising: {} });
        listeners.discover?.({ id: 'p1', name: 'old name', advertising: { localName: 'PM-S3-4B1FC4' } });
      }),
      stopScan: jest.fn(async () => undefined),
      connect: jest.fn(async () => undefined),
      disconnect: jest.fn(async () => undefined),
      retrieveServices: jest.fn(async () => ({})),
      getMaximumWriteValueLengthForWithoutResponse: jest.fn(async () => 40),
      startNotification: jest.fn(async () => undefined),
      write: jest.fn(async () => undefined),
      onDiscoverPeripheral: on('discover'),
      onDisconnectPeripheral: on('disconnect'),
      onDidUpdateValueForCharacteristic: on('value'),
    },
  };
});

// The app has no Node types, so its crypto is untyped here.
const { webcrypto } = jest.requireActual<any>('node:crypto');

const KEY_TEXT = 'AAECAwQFBgcICQoLDA0ODw'; // 00 01 … 0f
const CODE = `pvs1.PM-S3-4B1FC4.${KEY_TEXT}`;
const ble = BleManager as unknown as { listeners: Record<string, (event: unknown) => void>; write: jest.Mock; connect: jest.Mock };
const ascii = (text: string) => new TextEncoder().encode(text);

const INFO: SetupInfo = {
  type: 'info',
  serial: 'PM-S3-4B1FC4',
  firmware: '0.2.0',
  wifi: { ssid: null, connected: false, problem: 'NO_NETWORK' },
  deviceId: null,
  pairingCode: null,
};

/** The firmware's side of ble_setup.c, answering with `reply`. */
async function fakeDevice(reply: (request: Record<string, unknown>) => object, keyByte = 0) {
  const bytes = Uint8Array.from({ length: 16 }, (_, i) => i + keyByte);
  const key = await webcrypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const reader = new FrameReader();
  const requests: Record<string, unknown>[] = [];
  ble.write.mockImplementation(async (_p: string, _s: string, _c: string, frame: number[], max: number) => {
    expect(frame.length).toBeLessThanOrEqual(40);
    expect(max).toBe(frame.length); // the library must not split a frame again
    const message = reader.push(frame);
    if (!message) return;
    const plain = await webcrypto.subtle.decrypt(
      { name: 'AES-GCM', iv: message.slice(0, 12), additionalData: ascii('pvs1>') },
      key,
      message.slice(12),
    );
    const request = JSON.parse(new TextDecoder().decode(plain));
    requests.push(request);
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const body = await webcrypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: ascii('pvs1<') },
      key,
      ascii(JSON.stringify({ ...reply(request), id: request.id })),
    );
    for (const value of toFrames(Uint8Array.from([...iv, ...new Uint8Array(body)]), 30)) {
      ble.listeners.value?.({ peripheral: 'p1', characteristic: SETUP_ANSWER.toUpperCase(), value });
    }
  });
  return requests;
}

describe('setup code', () => {
  it('reads the serial number and the key', () => {
    expect(parseSetupCode(CODE)).toEqual({
      serial: 'PM-S3-4B1FC4',
      key: Uint8Array.from({ length: 16 }, (_, i) => i),
    });
  });

  it('ignores other codes', () => {
    expect(parseSetupCode('https://example.com')).toBeNull();
    expect(parseSetupCode('pvq1.AZOl8BERequLuwAAAAAAAQ.3.AAAAAAAAAAAAAAAA')).toBeNull();
    expect(parseSetupCode(`pvs1.PM-S3-4B1FC4.${KEY_TEXT}x`)).toBeNull();
  });
});

describe('frames', () => {
  it.each([1, 18, 19, 20, 38, 39, 500])('round-trips %i bytes', (length) => {
    const message = Uint8Array.from({ length }, (_, i) => i & 0xff);
    const frames = toFrames(message, 20);
    const reader = new FrameReader();
    const results = frames.map((f) => reader.push(f));
    expect(frames.every((f) => f.length <= 20)).toBe(true);
    expect(results.slice(0, -1).every((r) => r === null)).toBe(true);
    expect(results.at(-1)).toEqual(message);
  });

  it('skips a message it joined in the middle', () => {
    expect(new FrameReader().push([0x02, 1, 2])).toBeNull();
  });
});

describe('SetupDevice', () => {
  it('finds the scanned device and exchanges sealed commands with rising ids', async () => {
    const networks = [{ ssid: 'Kampüs Wi-Fi', rssi: -50, secure: true }];
    const requests = await fakeDevice((r) =>
      r.cmd === 'info' ? INFO : r.cmd === 'scan' ? { type: 'scan', networks } : { type: 'saved' },
    );
    const device = await SetupDevice.connect(parseSetupCode(CODE)!);
    expect(ble.connect).toHaveBeenCalledWith('p1');
    expect(await device.info()).toMatchObject({ serial: 'PM-S3-4B1FC4' });
    expect(await device.scan()).toEqual(networks);
    await device.join('Kampüs Wi-Fi', 'şifre1234', { apiUrl: 'https://api.example' });
    expect(requests.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(requests[2]).toMatchObject({ ssid: 'Kampüs Wi-Fi', password: 'şifre1234', apiUrl: 'https://api.example' });
    await device.close();
  });

  it('reports errors of the device and a lost connection', async () => {
    await fakeDevice(() => ({ type: 'error', error: 'WINDOW_OPEN' }));
    const device = await SetupDevice.connect(parseSetupCode(CODE)!);
    await expect(device.join('a', '')).rejects.toMatchObject({ code: 'WINDOW_OPEN' });
    ble.write.mockImplementation(async () => ble.listeners.disconnect?.({ peripheral: 'p1' }));
    await expect(device.info()).rejects.toMatchObject({ code: 'DISCONNECTED' });
  });
});

describe('joinNetwork', () => {
  const at = (wifi: Partial<SetupInfo['wifi']>): SetupInfo => ({ ...INFO, wifi: { ...INFO.wifi, ssid: 'New', ...wifi } });
  const run = (answers: SetupInfo[]) => {
    const info = jest.fn(async () => (answers.length > 1 ? answers.shift()! : answers[0]));
    return joinNetwork({ join: jest.fn(async () => undefined), info }, { ssid: 'New', password: 'x' }, async () => undefined);
  };

  it('waits through early failures until the device is online', async () => {
    const online = at({ connected: true, problem: null });
    await expect(run([at({ problem: 'AUTH_FAILED' }), at({ problem: 'OTHER' }), online])).resolves.toEqual(online);
  });

  it('reports a wrong password and gives up on a network that never answers', async () => {
    await expect(run([at({ problem: 'AUTH_FAILED' })])).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await expect(run([at({ problem: 'OTHER' })])).rejects.toMatchObject({ code: 'JOIN_TIMEOUT' });
  });
});

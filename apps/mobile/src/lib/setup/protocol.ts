// Setup of a Physical Master over Bluetooth (sdd/device-protocol.md §1.2):
// the code on its display, the encryption and the framing. The commands are
// the ones the web panel uses over USB (§1.1).

import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

import { base64UrlToBytes } from '@/lib/evidence/qr';

export const SETUP_SERVICE = '8bc0f41c-08a8-4f2b-ae9f-6033c7726341';
export const SETUP_REQUEST = 'd5f6dde7-c165-442b-a5f9-03f70e0e5237';
export const SETUP_ANSWER = 'e23db3c2-c61c-470d-ad1f-c4e5e487a3fa';

export type SetupCode = { serial: string; key: Uint8Array };

/** `pvs1.<serial>.<key base64url>`; null for any other QR code. */
export function parseSetupCode(text: string): SetupCode | null {
  const match = /^pvs1\.([A-Z0-9][A-Z0-9-]{3,39})\.([A-Za-z0-9_-]{22})$/.exec(text.trim());
  return match ? { serial: match[1], key: Uint8Array.from(base64UrlToBytes(match[2])) } : null;
}

export type SetupInfo = {
  type: 'info';
  serial: string;
  firmware: string;
  wifi: {
    ssid: string | null;
    connected: boolean;
    problem: 'NO_NETWORK' | 'NO_AP_FOUND' | 'AUTH_FAILED' | 'OTHER' | null;
  };
  /** Null until the device is registered. */
  deviceId: string | null;
  pairingCode: string | null;
};
export type SetupNetwork = { ssid: string; rssi: number; secure: boolean };
export type SetupAnswer =
  | SetupInfo
  | { type: 'scan'; networks: SetupNetwork[] }
  | { type: 'saved' }
  | { type: 'error'; error: string };

const ascii = (text: string) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));
const REQUEST_AAD = ascii('pvs1>');
const ANSWER_AAD = ascii('pvs1<');
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** AES-128-GCM with the key of the display; a sealed message is nonce, ciphertext, tag. */
export class SetupCipher {
  private constructor(private readonly key: AESEncryptionKey) {}

  static async create(key: Uint8Array): Promise<SetupCipher> {
    return new SetupCipher(await AESEncryptionKey.import(key));
  }

  async seal(request: object): Promise<Uint8Array> {
    const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(request)), this.key, {
      nonce: { length: NONCE_BYTES },
      tagLength: TAG_BYTES,
      additionalData: REQUEST_AAD,
    });
    return sealed.combined();
  }

  /** Rejects when the message was not sealed with this key. */
  async open(message: Uint8Array): Promise<SetupAnswer & { id?: number }> {
    const sealed = AESSealedData.fromCombined(message, { ivLength: NONCE_BYTES, tagLength: TAG_BYTES });
    const plain = await aesDecryptAsync(sealed, this.key, { additionalData: ANSWER_AAD });
    return JSON.parse(new TextDecoder().decode(plain));
  }
}

const FIRST = 0x01;
const LAST = 0x02;

/** Splits a sealed message into writes of at most `size` bytes, each with a leading flag byte. */
export function toFrames(message: Uint8Array, size: number): number[][] {
  const room = size - 1;
  const frames: number[][] = [];
  for (let at = 0; at < message.length; at += room) {
    const last = at + room >= message.length;
    frames.push([(at === 0 ? FIRST : 0) | (last ? LAST : 0), ...message.subarray(at, at + room)]);
  }
  return frames;
}

/** Joins notifications back into messages. */
export class FrameReader {
  private parts: number[] | null = null;

  /** The message once its last frame is in, else null. */
  push(frame: number[]): Uint8Array | null {
    const [flags, ...data] = frame;
    if (flags & FIRST) this.parts = [];
    if (!this.parts) return null; // joined in the middle
    this.parts.push(...data);
    if (!(flags & LAST)) return null;
    const message = Uint8Array.from(this.parts);
    this.parts = null;
    return message;
  }
}

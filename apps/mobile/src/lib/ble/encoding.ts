/**
 * On-air encoding of window tokens (sdd/device-protocol.md §3.2).
 *
 * A token is the first 16 bytes of HMAC-SHA256(sessionSecret, "PV1|BLE|" u8(w)),
 * derived by the backend (apps/api/src/shared/identifiers) and the Physical
 * Master. The app never derives tokens: students submit what they observe and
 * the Mobile Master gets its tokens from `GET /sessions/{id}/plan`. The API
 * takes the token as lower-case hex, all 16 bytes or the first 8.
 *
 * Carriers (firmware/main/beacon.h):
 * - manufacturer data with company 0xFFFF in the advertising packet: the
 *   first 8 token bytes, next to the fixed PRUVISION UUID. This is what a
 *   passive scan receives (iOS in the background or with the screen off).
 * - a 128-bit service UUID in the scan response whose text form is the token
 *   hex as 8-4-4-4-12 (on air the bytes are reversed, as BLE sends UUIDs
 *   little-endian): all 16 bytes, for active scans.
 * - service data under the fixed UUID with 8 bytes: the first test firmware
 *   (24 Oct 2026), still read.
 */

export const PRUVISION_SERVICE_UUID = '0aee33cd-f46f-4fab-9f40-77fd713135c2';
export const PRUVISION_LOCAL_NAME = 'PV';
/** Bluetooth SIG company identifier reserved for internal use and testing, as ble-manager keys it. */
export const PRUVISION_COMPANY_ID = 'ffff';
export const TOKEN_BYTES = 16;
export const TOKEN_PREFIX_BYTES = 8;

const HEX_32 = /^[0-9a-f]{32}$/;
const UUID_128 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function bytesToHex(bytes: ArrayLike<number>): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += (bytes[i] & 0xff).toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): number[] {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new RangeError(`Not hex: ${hex}`);
  }
  const bytes: number[] = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return bytes;
}

/** Token hex (16 bytes) to the service UUID that carries it. */
export function tokenToUuid(token: string): string {
  const hex = token.toLowerCase();
  if (!HEX_32.test(hex)) {
    throw new RangeError(`A token is 16 bytes of hex: ${token}`);
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A 128-bit service UUID back to token hex; `null` for 16/32-bit UUIDs and the fixed PRUVISION UUID. */
export function uuidToToken(uuid: string): string | null {
  const text = uuid.toLowerCase();
  if (!UUID_128.test(text) || text === PRUVISION_SERVICE_UUID) {
    return null;
  }
  return text.replaceAll('-', '');
}

/** The first `bytes` of a token, as sent in service data or to the API. */
export function tokenPrefix(token: string, bytes = TOKEN_PREFIX_BYTES): string {
  return token.toLowerCase().slice(0, bytes * 2);
}

/** Advertisement fields as react-native-ble-manager reports them on both platforms. */
export type AdvertisementFields = {
  localName?: string;
  serviceUUIDs?: string[];
  serviceData?: Record<string, { bytes: number[] }>;
  manufacturerData?: Record<string, { bytes: number[] }>;
};

export type TokenSighting = {
  carrier: 'uuid' | 'serviceData' | 'manufacturerData';
  /** Lower-case hex, 16 bytes from a UUID, 8 or 16 from service data. */
  token: string;
};

export type ReadAdvertisement = {
  /** The advertisement identifies itself as PRUVISION (fixed UUID or local name). */
  isPruvision: boolean;
  /** The fixed UUID is in the service UUID list, which is what scan filters match. */
  listsServiceUuid: boolean;
  sightings: TokenSighting[];
};

/**
 * Reads the tokens out of one advertisement. Rotating UUIDs count only when
 * the advertisement identifies itself as PRUVISION, so other devices' service
 * UUIDs are never mistaken for tokens or sent to the server.
 */
export function readAdvertisement(adv: AdvertisementFields): ReadAdvertisement {
  const uuids = (adv.serviceUUIDs ?? []).map((u) => u.toLowerCase());
  const data = Object.entries(adv.serviceData ?? {}).map(
    ([uuid, value]) => [uuid.toLowerCase(), value.bytes] as const,
  );
  const listsServiceUuid = uuids.includes(PRUVISION_SERVICE_UUID);
  const dataEntry = data.find(([uuid]) => uuid === PRUVISION_SERVICE_UUID);
  const isPruvision =
    listsServiceUuid || dataEntry !== undefined || adv.localName === PRUVISION_LOCAL_NAME;

  const sightings: TokenSighting[] = [];
  if (isPruvision) {
    for (const uuid of uuids) {
      const token = uuidToToken(uuid);
      if (token) sightings.push({ carrier: 'uuid', token });
    }
    if (dataEntry) {
      const [, bytes] = dataEntry;
      if (bytes.length === TOKEN_PREFIX_BYTES || bytes.length === TOKEN_BYTES) {
        sightings.push({ carrier: 'serviceData', token: bytesToHex(bytes) });
      }
    }
    // 0xFFFF is anyone's test ID, so it counts only next to the fixed UUID or the name.
    const maker = Object.entries(adv.manufacturerData ?? {}).find(([id]) => id.toLowerCase() === PRUVISION_COMPANY_ID)?.[1];
    if (maker && (maker.bytes.length === TOKEN_PREFIX_BYTES || maker.bytes.length === TOKEN_BYTES)) {
      sightings.push({ carrier: 'manufacturerData', token: bytesToHex(maker.bytes) });
    }
  }
  return { isPruvision, listsServiceUuid, sightings };
}

/** One AD structure of a raw advertisement (Bluetooth Core Supplement, Part A). */
export type AdStructure = { type: number; data: number[] };

/** Splits raw advertising bytes (Android `rawData`: advertising data then scan response) into AD structures. */
export function parseAdStructures(raw: ArrayLike<number>): AdStructure[] {
  const out: AdStructure[] = [];
  let i = 0;
  while (i < raw.length) {
    const length = raw[i];
    if (length === 0 || i + 1 + length > raw.length) break;
    out.push({ type: raw[i + 1], data: Array.from({ length: length - 1 }, (_, k) => raw[i + 2 + k]) });
    i += 1 + length;
  }
  return out;
}

/** A 128-bit UUID as sent on air (little-endian) to its text form. */
export function uuidFromAir(bytes: ArrayLike<number>): string {
  return tokenToUuid(bytesToHex(Array.from(bytes).reverse()));
}

const AD_NAMES: Record<number, string> = {
  0x01: 'flags',
  0x06: 'uuid128-incomplete',
  0x07: 'uuid128',
  0x08: 'name-short',
  0x09: 'name',
  0x0a: 'tx',
  0x21: 'data128',
  0xff: 'mfr',
};

/** Human-readable raw advertisement, for diagnostics. */
export function describeAdStructures(raw: ArrayLike<number>): string {
  return parseAdStructures(raw)
    .map(({ type, data }) => {
      const name = AD_NAMES[type] ?? `0x${type.toString(16).padStart(2, '0')}`;
      if ((type === 0x06 || type === 0x07) && data.length % 16 === 0) {
        const uuids = [];
        for (let k = 0; k < data.length; k += 16) uuids.push(uuidFromAir(data.slice(k, k + 16)));
        return `${name}:${uuids.join(',')}`;
      }
      if (type === 0x21 && data.length >= 16) {
        return `${name}:${uuidFromAir(data.slice(0, 16))}=${bytesToHex(data.slice(16))}`;
      }
      if (type === 0x08 || type === 0x09) {
        return `${name}:${String.fromCharCode(...data)}`;
      }
      return `${name}:${bytesToHex(data)}`;
    })
    .join(' ');
}

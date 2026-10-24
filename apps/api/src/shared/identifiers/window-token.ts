import { createHmac } from 'node:crypto';

/**
 * Broadcast tokens (api-design §7.1). The backend, the Physical Master
 * firmware and the Mobile Master derive them the same way:
 *
 *   token = first N bytes of HMAC-SHA256(sessionSecret, "PV1|" purpose "|" u8(windowIndex))
 *
 * Tokens carry no personal data and are valid for one session window only (NFR-S1).
 */
export type TokenPurpose = 'BLE' | 'QR';

export const BLE_TOKEN_BYTES = 16;
export const QR_MAC_BYTES = 12;

export function deriveWindowToken(
  sessionSecret: Buffer,
  purpose: TokenPurpose,
  windowIndex: number,
  length: number,
): Buffer {
  if (!Number.isInteger(windowIndex) || windowIndex < 0 || windowIndex > 255) {
    throw new RangeError('windowIndex must be an integer between 0 and 255');
  }
  return createHmac('sha256', sessionSecret)
    .update(
      Buffer.concat([
        Buffer.from(`PV1|${purpose}|`, 'ascii'),
        Buffer.of(windowIndex),
      ]),
    )
    .digest()
    .subarray(0, length);
}

/** BLE identifier of a window, as lower-case hex (what the student app submits). */
export function bleToken(sessionSecret: Buffer, windowIndex: number): string {
  return deriveWindowToken(
    sessionSecret,
    'BLE',
    windowIndex,
    BLE_TOKEN_BYTES,
  ).toString('hex');
}

import { timingSafeEqual } from 'node:crypto';
import { deriveWindowToken, QR_MAC_BYTES } from './window-token.js';

/**
 * QR payload shown on the Physical Master display or the instructor's screen
 * (UC-04): `pvq1.<sessionId base64url>.<windowIndex>.<mac base64url>`.
 */
export function qrPayload(
  sessionId: string,
  windowIndex: number,
  sessionSecret: Buffer,
): string {
  const id = Buffer.from(sessionId.replaceAll('-', ''), 'hex').toString(
    'base64url',
  );
  const mac = deriveWindowToken(
    sessionSecret,
    'QR',
    windowIndex,
    QR_MAC_BYTES,
  ).toString('base64url');
  return `pvq1.${id}.${windowIndex}.${mac}`;
}

export interface ParsedQr {
  sessionId: string;
  windowIndex: number;
  mac: Buffer;
}

export function parseQrPayload(payload: string): ParsedQr | null {
  const match =
    /^pvq1\.([A-Za-z0-9_-]{22})\.(\d{1,3})\.([A-Za-z0-9_-]{16})$/.exec(payload);
  if (!match) return null;
  const hex = Buffer.from(match[1], 'base64url').toString('hex');
  return {
    sessionId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    windowIndex: Number(match[2]),
    mac: Buffer.from(match[3], 'base64url'),
  };
}

export function isValidQrMac(parsed: ParsedQr, sessionSecret: Buffer): boolean {
  if (parsed.windowIndex > 255) return false;
  const expected = deriveWindowToken(
    sessionSecret,
    'QR',
    parsed.windowIndex,
    QR_MAC_BYTES,
  );
  return (
    parsed.mac.length === expected.length &&
    timingSafeEqual(parsed.mac, expected)
  );
}

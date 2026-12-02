// QR evidence payloads (UC-04), as apps/api/src/shared/identifiers/qr-token.ts
// builds them: `pvq1.<sessionId base64url>.<windowIndex>.<mac base64url>`.
// The app only reads the session out of it; the server checks the MAC.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function base64UrlToBytes(text: string): number[] {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text) {
    const value = ALPHABET.indexOf(ch);
    if (value < 0) throw new RangeError(`Not base64url: ${text}`);
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return bytes;
}

export type QrPayload = { sessionId: string; windowIndex: number; payload: string };

export function parseQrPayload(text: string): QrPayload | null {
  const payload = text.trim();
  const match = /^pvq1\.([A-Za-z0-9_-]{22})\.(\d{1,3})\.([A-Za-z0-9_-]{16})$/.exec(payload);
  if (!match) return null;
  const hex = base64UrlToBytes(match[1])
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const windowIndex = Number(match[2]);
  if (windowIndex > 255) return null;
  return {
    sessionId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    windowIndex,
    payload,
  };
}

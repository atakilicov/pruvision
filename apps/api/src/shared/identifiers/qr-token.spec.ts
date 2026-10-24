import { isValidQrMac, parseQrPayload, qrPayload } from './qr-token.js';

describe('QR payload (UC-04)', () => {
  const secret = Buffer.alloc(32, 3);
  const sessionId = '0193a5f0-1111-7aaa-8bbb-000000000001';

  it('round-trips the session and window and verifies the MAC', () => {
    const payload = qrPayload(sessionId, 3, secret);
    const parsed = parseQrPayload(payload);

    expect(payload).toMatch(/^pvq1\.[\w-]{22}\.3\.[\w-]{16}$/);
    expect(parsed).toMatchObject({ sessionId, windowIndex: 3 });
    expect(isValidQrMac(parsed!, secret)).toBe(true);
    expect(isValidQrMac(parsed!, Buffer.alloc(32, 4))).toBe(false);
  });

  it('detects a changed window number and malformed input', () => {
    const forged = qrPayload(sessionId, 3, secret).replace('.3.', '.4.');
    expect(isValidQrMac(parseQrPayload(forged)!, secret)).toBe(false);
    expect(parseQrPayload('pvq1.abc.1.def')).toBeNull();
  });
});

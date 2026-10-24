import { bleToken, deriveWindowToken } from './window-token.js';

describe('window tokens (api-design §7.1)', () => {
  const secret = Buffer.alloc(32, 7);

  it('is deterministic, so the firmware can derive the same value offline', () => {
    expect(bleToken(secret, 1)).toBe(bleToken(Buffer.alloc(32, 7), 1));
    expect(bleToken(secret, 1)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('differs per window, per purpose and per session', () => {
    const tokens = new Set([
      bleToken(secret, 0),
      bleToken(secret, 1),
      deriveWindowToken(secret, 'QR', 1, 16).toString('hex'),
      bleToken(Buffer.alloc(32, 8), 1),
    ]);
    expect(tokens.size).toBe(4);
  });

  it('matches the documented HMAC construction', async () => {
    const { createHmac } = await import('node:crypto');
    const expected = createHmac('sha256', secret)
      .update(Buffer.concat([Buffer.from('PV1|BLE|'), Buffer.of(3)]))
      .digest()
      .subarray(0, 16)
      .toString('hex');
    expect(bleToken(secret, 3)).toBe(expected);
  });

  it('rejects window indexes that do not fit in one byte', () => {
    expect(() => bleToken(secret, 256)).toThrow(RangeError);
  });
});

import { base64UrlToBytes, parseQrPayload } from './qr';

// sdd/device-protocol.md §3.2
const VECTOR = 'pvq1.AZOl8BEReqqLuwAAAAAAAQ.2.VFgZhhWHf3O5lSSL';

describe('parseQrPayload', () => {
  it('reads the test vector', () => {
    expect(parseQrPayload(VECTOR)).toEqual({
      sessionId: '0193a5f0-1111-7aaa-8bbb-000000000001',
      windowIndex: 2,
      payload: VECTOR,
    });
  });

  it('tolerates surrounding whitespace from scanners', () => {
    expect(parseQrPayload(` ${VECTOR}\n`)?.windowIndex).toBe(2);
  });

  it('rejects anything else', () => {
    expect(parseQrPayload('https://example.com')).toBeNull();
    expect(parseQrPayload('pvq1.AZOl8BEReqqLuwAAAAAAAQ.256.VFgZhhWHf3O5lSSL')).toBeNull();
    expect(parseQrPayload('pvq2.AZOl8BEReqqLuwAAAAAAAQ.2.VFgZhhWHf3O5lSSL')).toBeNull();
  });
});

describe('base64UrlToBytes', () => {
  it('decodes without padding', () => {
    expect(base64UrlToBytes('AQID')).toEqual([1, 2, 3]);
    expect(base64UrlToBytes('_-8')).toEqual([0xff, 0xef]);
  });
});

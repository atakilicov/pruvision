import { randomBytes } from 'node:crypto';
import { SecretBox } from './secret-box.js';

describe('SecretBox', () => {
  const box = new SecretBox(randomBytes(32));

  it('round-trips and uses a fresh IV each time', () => {
    const secret = randomBytes(32);
    const a = box.seal(secret);
    const b = box.seal(secret);

    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(box.open(a).equals(secret)).toBe(true);
  });

  it('detects tampering and wrong keys', () => {
    const sealed = box.seal(randomBytes(32));
    sealed[sealed.length - 1] ^= 1;
    expect(() => box.open(sealed)).toThrow();
    expect(() =>
      new SecretBox(randomBytes(32)).open(box.seal(randomBytes(8))),
    ).toThrow();
  });
});

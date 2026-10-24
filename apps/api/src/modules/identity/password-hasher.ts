import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;

/**
 * Password hashing with Node's built-in scrypt. Hashes are stored as
 * `scrypt$N$r$p$salt$key`, so the cost parameters can be raised later
 * without breaking existing hashes.
 */
export class PasswordHasher {
  private dummyHash?: Promise<string>;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await derive(password, salt, PARAMS);
    return [
      'scrypt',
      PARAMS.N,
      PARAMS.r,
      PARAMS.p,
      salt.toString('base64'),
      key.toString('base64'),
    ].join('$');
  }

  async verify(stored: string, password: string): Promise<boolean> {
    const [algorithm, n, r, p, salt, key] = stored.split('$');
    if (algorithm !== 'scrypt' || !salt || !key) return false;
    const expected = Buffer.from(key, 'base64');
    const actual = await derive(password, Buffer.from(salt, 'base64'), {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: PARAMS.maxmem,
    });
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }

  /** Spends the same time as a real check when the account does not exist. */
  async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('pruvision-timing-equaliser');
    await this.verify(await this.dummyHash, password);
  }
}

function derive(
  password: string,
  salt: Buffer,
  options: { N: number; r: number; p: number; maxmem: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password.normalize('NFKC'),
      salt,
      KEY_LENGTH,
      options,
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

import { createHash, randomBytes } from 'node:crypto';

/** Random URL-safe secret for links and refresh tokens. Only its hash is stored. */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashSecureToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

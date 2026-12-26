import { createHash } from 'node:crypto';
import { ExecutionContext, SetMetadata } from '@nestjs/common';

const AUTH_RATE_LIMITED = 'http:authRateLimited';

/** Applies the stricter `auth` throttler (login, refresh, password reset). */
export const AuthRateLimit = () => SetMetadata(AUTH_RATE_LIMITED, true);

export function isAuthRateLimited(context: ExecutionContext): boolean {
  return Reflect.getMetadata(AUTH_RATE_LIMITED, context.getClass()) === true;
}

interface TrackedRequest {
  ip?: string;
  path?: string;
  headers?: Record<string, unknown>;
  body?: unknown;
}

const fingerprint = (value: string) =>
  createHash('sha256').update(value).digest('base64url').slice(0, 22);

/**
 * Who a request counts against in the general limit. A lecture hall, a campus
 * and the panel's server each reach the API from one address, so a request
 * with a token counts against that token; only anonymous ones count by address.
 */
export function clientTracker(req: TrackedRequest): string {
  const header = req.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return `t:${fingerprint(header)}`;
  }
  return req.ip ?? 'unknown';
}

/**
 * The `auth` limit guards passwords, so it counts by address, except for a
 * token refresh: that presents an unguessable token and counts against it
 * (every phone of a class refreshes in the same minute before a lecture).
 */
export function authTracker(req: TrackedRequest): string {
  const token = (req.body as { refreshToken?: unknown } | undefined)
    ?.refreshToken;
  if (req.path?.endsWith('/auth/refresh') && typeof token === 'string') {
    return `r:${fingerprint(token)}`;
  }
  return req.ip ?? 'unknown';
}

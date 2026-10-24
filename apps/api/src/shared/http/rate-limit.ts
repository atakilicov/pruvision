import { ExecutionContext, SetMetadata } from '@nestjs/common';

const AUTH_RATE_LIMITED = 'http:authRateLimited';

/** Applies the stricter `auth` throttler (login, refresh, password reset). */
export const AuthRateLimit = () => SetMetadata(AUTH_RATE_LIMITED, true);

export function isAuthRateLimited(context: ExecutionContext): boolean {
  return Reflect.getMetadata(AUTH_RATE_LIMITED, context.getClass()) === true;
}

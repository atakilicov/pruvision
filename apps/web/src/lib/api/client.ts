import 'server-only';
import type { paths } from '@pruvision/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import createClient from 'openapi-fetch';
import { ACCESS_COOKIE, apiBaseUrl } from '../session/tokens';
import { ApiError, toProblem } from './problem';

/** Unauthenticated calls (sign-in, refresh). */
export function publicApi() {
  return createClient<paths>({ baseUrl: apiBaseUrl() });
}

/** Calls as the signed-in user. Without a session the user goes to sign-in. */
export async function api() {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) redirect('/sign-in');
  return createClient<paths>({ baseUrl: apiBaseUrl(), headers: { Authorization: `Bearer ${token}` } });
}

/**
 * Returns `data` of a successful call. A rejected token ends the session;
 * any other failure becomes an ApiError for the nearest error boundary.
 */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.status === 401) redirect('/auth/expired');
  if (result.data === undefined || !result.response.ok) {
    throw new ApiError(toProblem(result.error, result.response.status));
  }
  return result.data;
}

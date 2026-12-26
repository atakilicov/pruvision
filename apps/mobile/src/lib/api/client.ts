import type { paths } from '@pruvision/contracts';
import createClient from 'openapi-fetch';

import { API_ORIGIN } from '@/config';
import { session } from '@/lib/auth/session';

import { HEADERS } from './public';
import { send, unpack } from './transport';

/**
 * fetch with the access token. A 401 refreshes the token once and repeats
 * the request; if the refresh ends the session, the 401 stands. While a
 * refresh cannot be done for now (no network, rate limit), the request fails
 * like one that never left the phone, so callers try again later.
 */
async function authorizedFetch(request: Request): Promise<Response> {
  const outgoing = await unpack(request);
  const token = await session.accessToken();
  if (!token) {
    if (signedIn()) throw new Error(NOT_RENEWED);
    // Signed out: the API answers 401, which callers already handle.
    return send(outgoing);
  }
  const response = await send(outgoing, { Authorization: `Bearer ${token}` });
  if (response.status !== 401) return response;
  const renewed = await session.renewAfter(token);
  if (renewed) return send(outgoing, { Authorization: `Bearer ${renewed}` });
  if (signedIn()) throw new Error(NOT_RENEWED);
  return response;
}

const NOT_RENEWED = 'The access token could not be renewed yet';
const signedIn = () => session.getState().phase === 'signedIn';

/** Calls as the signed-in user. Use with `call()` from ./public. */
export const api = createClient<paths>({ baseUrl: API_ORIGIN, headers: HEADERS, fetch: authorizedFetch });

/** Headers for downloads that do not go through openapi-fetch. */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = await session.accessToken();
  return token ? { ...HEADERS, Authorization: `Bearer ${token}` } : { ...HEADERS };
}

export { call } from './public';

import type { paths } from '@pruvision/contracts';
import createClient from 'openapi-fetch';

import { API_ORIGIN } from '@/config';
import { session } from '@/lib/auth/session';

import { HEADERS } from './public';
import { send, unpack } from './transport';

/**
 * fetch with the access token. A 401 refreshes the token once and repeats
 * the request; if the refresh fails the session ends and the 401 stands.
 */
async function authorizedFetch(request: Request): Promise<Response> {
  const outgoing = await unpack(request);
  const token = await session.accessToken();
  const response = await send(outgoing, token ? { Authorization: `Bearer ${token}` } : undefined);
  if (response.status !== 401 || !token) return response;
  const renewed = await session.renewAfter(token);
  if (!renewed) return response;
  return send(outgoing, { Authorization: `Bearer ${renewed}` });
}

/** Calls as the signed-in user. Use with `call()` from ./public. */
export const api = createClient<paths>({ baseUrl: API_ORIGIN, headers: HEADERS, fetch: authorizedFetch });

/** Headers for downloads that do not go through openapi-fetch. */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = await session.accessToken();
  return token ? { ...HEADERS, Authorization: `Bearer ${token}` } : { ...HEADERS };
}

export { call } from './public';

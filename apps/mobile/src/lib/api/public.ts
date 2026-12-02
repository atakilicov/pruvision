import type { paths } from '@pruvision/contracts';
import createClient from 'openapi-fetch';

import { API_ORIGIN } from '@/config';

import { ApiError, toProblem } from './problem';
import { send, unpack } from './transport';

export const HEADERS = { 'Accept-Language': 'en' };

/** Unauthenticated calls: sign-in, context selection, refresh. */
export const publicApi = createClient<paths>({
  baseUrl: API_ORIGIN,
  headers: HEADERS,
  fetch: async (request) => send(await unpack(request)),
});

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * Awaits an openapi-fetch call and returns `data`, or throws an ApiError.
 * A failed request without a response becomes `NETWORK_ERROR` (status 0).
 */
export async function call<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await request;
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR' });
  }
  if (!result.response.ok) {
    throw new ApiError(toProblem(result.error, result.response.status));
  }
  return result.data as T;
}

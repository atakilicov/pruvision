import 'server-only';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, apiBaseUrl } from '../session/tokens';

/**
 * Streams a file from the API to the browser with the session's token
 * (BFF, WD-03): the browser never holds the token itself.
 */
export async function proxyFile(path: string): Promise<Response> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return new Response('Sign in again.', { status: 401 });
  const upstream = await fetch(`${apiBaseUrl()}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!upstream.ok || !upstream.body) {
    return new Response(
      upstream.status === 409 ? 'The file is not available (any more).' : 'The file could not be downloaded.',
      {
        status: upstream.status === 409 ? 409 : 502,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      },
    );
  }
  const headers = new Headers();
  for (const name of ['content-type', 'content-disposition', 'content-length']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('Cache-Control', 'private, no-store');
  return new Response(upstream.body, { status: 200, headers });
}

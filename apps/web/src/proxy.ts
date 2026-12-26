import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  apiBaseUrl,
  REFRESH_COOKIE,
  SELECTION_COOKIE,
  SESSION_COOKIES,
  tokenCookies,
  type TokenPair,
} from './lib/session/tokens';

/**
 * Optimistic session check before rendering. Refreshes an expired access
 * token here, because Server Components cannot write cookies while
 * rendering. The API still verifies every token.
 */
export async function proxy(request: NextRequest) {
  const onSignIn = request.nextUrl.pathname.startsWith('/sign-in');
  if (request.cookies.has(ACCESS_COOKIE)) {
    return onSignIn ? NextResponse.redirect(new URL('/dashboard', request.url)) : NextResponse.next();
  }

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const pair = refreshToken ? await refreshOnce(refreshToken) : null;
  // The API did not answer (restarting, network): the session may well be fine, so the cookies
  // stay. The page finds no access token and shows sign-in; the next request tries again.
  if (pair === 'unavailable') return NextResponse.next();
  if (pair) {
    const cookies = tokenCookies(pair);
    // Visible to this render as well as to the browser.
    for (const cookie of cookies) request.cookies.set(cookie.name, cookie.value);
    const response = onSignIn
      ? NextResponse.redirect(new URL('/dashboard', request.url))
      : NextResponse.next({ request: { headers: request.headers } });
    for (const cookie of cookies) response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  if (onSignIn) return NextResponse.next();
  // A Server Action is a POST from a page that is already open. Redirected, it would be posted
  // again to /sign-in, which does not know the action, and the page would show an error. Let it
  // run instead: without a session `api()` sends the person to sign-in the way actions do.
  const isAction = request.method === 'POST' && request.headers.has('next-action');
  const response = isAction
    ? NextResponse.next()
    : NextResponse.redirect(new URL(refreshToken ? '/sign-in?expired=1' : '/sign-in', request.url));
  for (const name of SESSION_COOKIES.filter((name) => name !== SELECTION_COOKIE))
    response.cookies.delete(name);
  return response;
}

/** How long the answer to a refresh is kept for requests that still carry the old token. */
const REFRESH_REUSE_MS = 10_000;
type Refreshed = TokenPair | null | 'unavailable';
const refreshes = new Map<string, { pair: Promise<Refreshed>; until: number }>();

/**
 * One refresh per refresh token. Pages prefetch several links at once, so a handful of requests
 * arrive together after the access cookie has expired, all with the same refresh token. The API
 * rotates it on first use and treats a second use as theft (it ends the session), so those
 * requests share one call and get the same new pair. The proxy runs in the Node.js server
 * process, where this map lives between requests; with several server processes a request that
 * lands on another one refreshes on its own, as before.
 */
function refreshOnce(refreshToken: string): Promise<Refreshed> {
  const now = Date.now();
  for (const [token, entry] of refreshes) if (entry.until <= now) refreshes.delete(token);
  const known = refreshes.get(refreshToken);
  if (known) return known.pair;
  const pair = refresh(refreshToken);
  const entry = { pair, until: Number.POSITIVE_INFINITY };
  refreshes.set(refreshToken, entry);
  void pair.then((result) => {
    // A failure is not kept: the next request tries again (the API may only have been restarting).
    if (result && result !== 'unavailable') entry.until = Date.now() + REFRESH_REUSE_MS;
    else if (refreshes.get(refreshToken) === entry) refreshes.delete(refreshToken);
  });
  return pair;
}

/** The new pair; null when the API refused the token (the session is over); 'unavailable' when it could not say. */
async function refresh(refreshToken: string): Promise<Refreshed> {
  try {
    const response = await fetch(`${apiBaseUrl()}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (response.ok) return (await response.json()) as TokenPair;
    return response.status >= 500 || response.status === 429 ? 'unavailable' : null;
  } catch {
    return 'unavailable';
  }
}

export const config = {
  // Everything except static files (the brand artwork, the 3D device and its display fonts, and the
  // tab icons are fetched by the sign-in page and by browsers without a session) and the route that
  // clears an expired session. The product page (`/`, hence `.+`) and its pictures (site/) are public.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|brand/|models/|site/|auth/expired).+)'],
};

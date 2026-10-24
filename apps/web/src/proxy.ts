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
  const pair = refreshToken ? await refresh(refreshToken) : null;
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
  const signIn = new URL('/sign-in', request.url);
  const response = NextResponse.redirect(signIn);
  for (const name of SESSION_COOKIES.filter((name) => name !== SELECTION_COOKIE))
    response.cookies.delete(name);
  return response;
}

async function refresh(refreshToken: string): Promise<TokenPair | null> {
  try {
    const response = await fetch(`${apiBaseUrl()}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    return response.ok ? ((await response.json()) as TokenPair) : null;
  } catch {
    return null;
  }
}

export const config = {
  // Everything except static files (the brand artwork, the 3D device and its display fonts, and the
  // tab icons are fetched by the sign-in page and by browsers without a session) and the route that
  // clears an expired session.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|brand/|models/|auth/expired).*)'],
};

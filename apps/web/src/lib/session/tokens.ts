// Session cookies of the panel (BFF pattern): the API tokens live only in
// httpOnly cookies; the browser never sees them. Used by proxy.ts and actions.

export const ACCESS_COOKIE = 'pv_at';
export const REFRESH_COOKIE = 'pv_rt';
/** Pending institution choice after sign-in (UC-01 step 3). */
export const SELECTION_COOKIE = 'pv_sel';

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface CookieToSet {
  name: string;
  value: string;
  options: {
    httpOnly: true;
    sameSite: 'lax';
    secure: boolean;
    path: '/';
    maxAge: number;
  };
}

function options(maxAge: number): CookieToSet['options'] {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

/** The access cookie expires 30 s before the token, so the proxy refreshes in time. */
export function tokenCookies(pair: TokenPair): CookieToSet[] {
  const refreshSeconds = Math.floor((Date.parse(pair.refreshTokenExpiresAt) - Date.now()) / 1000);
  return [
    {
      name: ACCESS_COOKIE,
      value: pair.accessToken,
      options: options(Math.max(pair.accessTokenExpiresIn - 30, 30)),
    },
    { name: REFRESH_COOKIE, value: pair.refreshToken, options: options(Math.max(refreshSeconds, 0)) },
  ];
}

export function selectionCookie(value: string): CookieToSet {
  return { name: SELECTION_COOKIE, value, options: options(5 * 60) };
}

export const SESSION_COOKIES = [ACCESS_COOKIE, REFRESH_COOKIE, SELECTION_COOKIE];

export function apiBaseUrl(): string {
  return process.env.API_BASE_URL ?? 'http://localhost:3000';
}

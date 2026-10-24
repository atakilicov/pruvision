import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIES } from '@/lib/session/tokens';

/** The API rejected the token (e.g. membership deactivated): clear the session, then sign in again. */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/sign-in?expired=1', request.url));
  for (const name of SESSION_COOKIES) response.cookies.delete(name);
  return response;
}

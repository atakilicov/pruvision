'use server';

import type { Schema } from '@pruvision/contracts';
import createClient from 'openapi-fetch';
import type { paths } from '@pruvision/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { publicApi } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import {
  apiBaseUrl,
  REFRESH_COOKIE,
  SELECTION_COOKIE,
  SESSION_COOKIES,
  selectionCookie,
  tokenCookies,
  type TokenPair,
} from '@/lib/session/tokens';
import { NOT_AN_ADMIN, signInMessage } from './messages';

export interface SignInState {
  error?: string;
}

type LoginContext = Schema<'LoginContextResponse'>;

/** UC-01 steps 1–4 on the web panel. */
export async function signIn(_state: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { error: 'Enter your e-mail and password.' };

  const result = await (await publicApi()).POST('/api/v1/auth/login', { body: { email, password } });
  if (!result.data) {
    return { error: signInMessage(toProblem(result.error, result.response.status)) };
  }

  if (result.data.status === 'CONTEXT_SELECTION_REQUIRED') {
    const contexts = (result.data.contexts ?? []).filter(isPanelContext);
    if (contexts.length === 0) return { error: NOT_AN_ADMIN };
    const jar = await cookies();
    const { name, value, options } = selectionCookie(
      JSON.stringify({ selectionToken: result.data.selectionToken, contexts }),
    );
    jar.set(name, value, options);
    redirect('/sign-in/choose');
  }

  const tokens = result.data.tokens!;
  if (!(await opensPanel(tokens.accessToken))) {
    await revoke(tokens.refreshToken);
    return { error: NOT_AN_ADMIN };
  }
  await startSession(tokens);
  redirect('/dashboard');
}

/** UC-01 step 3: the person picked one of their institutions. */
export async function chooseContext(form: FormData): Promise<void> {
  const jar = await cookies();
  const pending = jar.get(SELECTION_COOKIE)?.value;
  if (!pending) redirect('/sign-in');
  const { selectionToken } = JSON.parse(pending) as { selectionToken: string };
  const scope = form.get('scope') === 'PLATFORM' ? 'PLATFORM' : 'INSTITUTION';
  const institutionId = form.get('institutionId');

  const result = await (await publicApi()).POST('/api/v1/auth/select-context', {
    body: {
      selectionToken,
      scope,
      ...(scope === 'INSTITUTION' && typeof institutionId === 'string' && { institutionId }),
    },
  });
  jar.delete(SELECTION_COOKIE);
  if (!result.data) redirect('/sign-in?expired=1');
  await startSession(result.data);
  redirect('/dashboard');
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;
  if (refreshToken) await revoke(refreshToken);
  for (const name of SESSION_COOKIES) jar.delete(name);
  redirect('/sign-in');
}

async function startSession(tokens: TokenPair): Promise<void> {
  const jar = await cookies();
  for (const { name, value, options } of tokenCookies(tokens)) jar.set(name, value, options);
}

/** The panel serves Institution Admins (W01–W10) and platform administrators (P01–P03). */
function isPanelContext(context: LoginContext): boolean {
  return context.scope === 'PLATFORM' || context.roles.includes('INSTITUTION_ADMIN');
}

async function opensPanel(accessToken: string): Promise<boolean> {
  const client = createClient<paths>({
    baseUrl: apiBaseUrl(),
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const { data } = await client.GET('/api/v1/me');
  return Boolean(data && (data.platformRoles.length > 0 || data.roles.includes('INSTITUTION_ADMIN')));
}

async function revoke(refreshToken: string): Promise<void> {
  await (await publicApi()).POST('/api/v1/auth/logout', { body: { refreshToken } });
}

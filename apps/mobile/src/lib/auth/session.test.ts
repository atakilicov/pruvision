// Sign-in, membership choice and refresh rotation against a fake API.

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => void mockStore.set(key, value)),
  deleteItemAsync: jest.fn(async (key: string) => void mockStore.delete(key)),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '0193a6c2-0000-7000-8000-000000000001' }));

type Call = { method: string; path: string; body: unknown; auth: string | null };
const calls: Call[] = [];
const sent = (path: string) => calls.find((c) => c.path === `/api/v1${path}`);
let respond: (call: Call) => { status: number; body?: unknown };

globalThis.fetch = jest.fn(async (url: string, init: RequestInit & { headers: Record<string, string> }) => {
  const call: Call = {
    method: init.method ?? 'GET',
    path: new URL(url).pathname,
    body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    auth: init.headers.Authorization ?? init.headers.authorization ?? null,
  };
  calls.push(call);
  const { status, body } = respond(call);
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}) as unknown as typeof fetch;

const pair = (n: number, expiresIn = 900) => ({
  tokenType: 'Bearer',
  accessToken: `access-${n}`,
  accessTokenExpiresIn: expiresIn,
  refreshToken: `refresh-${n}`,
  refreshTokenExpiresAt: '2026-12-01T00:00:00.000Z',
});

const me = (roles: string[]) => ({
  userId: 'u1',
  email: 'elif@ogr.demo.edu.tr',
  fullName: 'Elif Yılmaz',
  locale: null,
  institution: { id: 'i1', name: 'Demo University' },
  membershipId: 'm1',
  roles,
  platformRoles: [],
  phoneBound: true,
});

// Imported after fetch is replaced: openapi-fetch keeps the global it finds.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { session } = require('./session') as typeof import('./session');

beforeEach(async () => {
  calls.length = 0;
  mockStore.clear();
  await session.signOut();
  calls.length = 0;
});

it('signs a student in with the installation ID and picks the only role', async () => {
  respond = (c) =>
    c.path === '/api/v1/auth/login'
      ? { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } }
      : { status: 200, body: me(['STUDENT']) };

  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');

  expect(sent('/auth/login')?.body).toMatchObject({
    email: 'elif@ogr.demo.edu.tr',
    installationId: '0193a6c2-0000-7000-8000-000000000001',
    platform: 'IOS',
  });
  expect(sent('/me')?.auth).toBe('Bearer access-1');
  expect(session.getState()).toMatchObject({ phase: 'signedIn', mode: 'STUDENT', institutionId: 'i1' });
  expect(mockStore.get('pv.refresh')).toBe('refresh-1');
});

it('lets someone with several memberships choose one', async () => {
  respond = (c) =>
    c.path === '/api/v1/auth/login'
      ? {
          status: 200,
          body: {
            status: 'CONTEXT_SELECTION_REQUIRED',
            selectionToken: 'sel',
            contexts: [
              { scope: 'INSTITUTION', institutionId: 'i1', institutionName: 'Demo', roles: ['INSTRUCTOR'], platformRoles: [] },
              { scope: 'INSTITUTION', institutionId: 'i2', institutionName: 'Işık', roles: ['INSTRUCTOR', 'INSTITUTION_ADMIN'], platformRoles: [] },
            ],
          },
        }
      : { status: 200, body: pair(2) };

  await session.signIn('kaya@demo.edu.tr', 'Pruvision2026');
  expect(session.getState().phase).toBe('selecting');
  expect(session.getState().memberships.map((m) => m.roles)).toEqual([['INSTRUCTOR'], ['INSTRUCTOR']]);

  await session.choose('i2', 'INSTRUCTOR');
  expect(sent('/auth/select-context')?.body).toEqual({ selectionToken: 'sel', scope: 'INSTITUTION', institutionId: 'i2' });
  expect(session.getState()).toMatchObject({ phase: 'signedIn', mode: 'INSTRUCTOR', institutionId: 'i2' });
});

const expireAccessToken = () => {
  const now = Date.now() + 20 * 60_000;
  jest.spyOn(Date, 'now').mockReturnValue(now);
};

afterEach(() => jest.restoreAllMocks());

it('refreshes once for parallel requests, as a second refresh would look like token reuse', async () => {
  let refreshes = 0;
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } };
    if (c.path === '/api/v1/auth/refresh') return { status: 200, body: pair(10 + ++refreshes) };
    return { status: 200, body: me(['STUDENT']) };
  };
  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  expireAccessToken();

  const tokens = await Promise.all([session.accessToken(), session.accessToken(), session.accessToken()]);
  expect(refreshes).toBe(1);
  expect(tokens).toEqual(['access-11', 'access-11', 'access-11']);
});

it('ends the session when the refresh token is refused', async () => {
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } };
    if (c.path === '/api/v1/auth/refresh') return { status: 401, body: { status: 401, code: 'REFRESH_TOKEN_REUSED' } };
    return { status: 200, body: me(['STUDENT']) };
  };
  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  expireAccessToken();

  expect(await session.accessToken()).toBeNull();
  expect(session.getState()).toMatchObject({ phase: 'signedOut', notice: expect.stringContaining('sign in again') });
  expect(mockStore.has('pv.refresh')).toBe(false);
});

it('keeps the session when the refresh fails for lack of network', async () => {
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } };
    if (c.path === '/api/v1/auth/refresh') throw new TypeError('Network request failed');
    return { status: 200, body: me(['STUDENT']) };
  };
  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  expireAccessToken();

  expect(await session.accessToken()).toBeNull();
  expect(session.getState().phase).toBe('signedIn');
});

it('keeps the session when the refresh is rate limited, and tries again after a pause', async () => {
  let limited = true;
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } };
    if (c.path === '/api/v1/auth/refresh')
      return limited ? { status: 429, body: { status: 429, code: 'TOO_MANY_REQUESTS' } } : { status: 200, body: pair(2) };
    return { status: 200, body: me(['STUDENT']) };
  };
  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  const later = Date.now() + 20 * 60_000;
  const clock = jest.spyOn(Date, 'now').mockReturnValue(later);

  expect(await session.accessToken()).toBeNull();
  expect(session.getState()).toMatchObject({ phase: 'signedIn', notice: null });
  expect(mockStore.get('pv.refresh')).toBe('refresh-1');

  // Not again with every request while the limit lasts.
  limited = false;
  expect(await session.accessToken()).toBeNull();
  expect(calls.filter((c) => c.path === '/api/v1/auth/refresh')).toHaveLength(1);

  clock.mockReturnValue(later + 11_000);
  expect(await session.accessToken()).toBe('access-2');
  expect(mockStore.get('pv.refresh')).toBe('refresh-2');
});

it('ends the session when the account may no longer be used', async () => {
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } };
    if (c.path === '/api/v1/auth/refresh') return { status: 403, body: { status: 403, code: 'ACCOUNT_DISABLED' } };
    return { status: 200, body: me(['STUDENT']) };
  };
  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  expireAccessToken();

  expect(await session.accessToken()).toBeNull();
  expect(session.getState().phase).toBe('signedOut');
});

it('stays signed out until the person and the membership are known', async () => {
  const phases: string[] = [];
  const stop = session.subscribe(() => phases.push(`${session.getState().phase}:${session.getState().mode}`));
  respond = (c) =>
    c.path === '/api/v1/auth/login'
      ? { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1) } }
      : { status: 200, body: me(['STUDENT']) };

  await session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026');
  stop();

  // No "signed in without a role" in between: M03 would show for a moment.
  expect(phases).toEqual(['signedIn:STUDENT']);
});

it('signs out to move the phone link when switching to a student membership bound elsewhere', async () => {
  const student = { scope: 'INSTITUTION', institutionId: 'i2', institutionName: 'Işık', roles: ['STUDENT'], platformRoles: [] };
  const instructor = { scope: 'INSTITUTION', institutionId: 'i1', institutionName: 'Demo', roles: ['INSTRUCTOR'], platformRoles: [] };
  respond = (c) => {
    if (c.path === '/api/v1/auth/login')
      return { status: 200, body: { status: 'CONTEXT_SELECTION_REQUIRED', selectionToken: 'sel', contexts: [instructor, student] } };
    if (c.path === '/api/v1/auth/select-context') return { status: 200, body: pair(1) };
    if (c.path === '/api/v1/auth/switch-context') return { status: 409, body: { status: 409, code: 'DEVICE_BINDING_CONFLICT' } };
    if (c.path === '/api/v1/auth/logout') return { status: 204 };
    return { status: 200, body: me(['INSTRUCTOR']) };
  };
  await session.signIn('kaya@demo.edu.tr', 'Pruvision2026');
  await session.choose('i1', 'INSTRUCTOR');

  await expect(session.choose('i2', 'STUDENT')).rejects.toMatchObject({ code: 'DEVICE_BINDING_CONFLICT' });
  expect(session.getState().phase).toBe('signedIn');

  // Confirmed: switch-context cannot rebind, so the next sign-in does.
  await session.choose('i2', 'STUDENT', true);
  expect(session.getState()).toMatchObject({ phase: 'signedOut', notice: expect.stringContaining('Sign in again') });
  expect(calls.filter((c) => c.path === '/api/v1/auth/switch-context')).toHaveLength(1);

  calls.length = 0;
  await session.signIn('Kaya@demo.edu.tr', 'Pruvision2026');
  expect(sent('/auth/login')?.body).toMatchObject({ rebindDevice: true });
});

it('does not bring a session back that a failed refresh ended during sign-in', async () => {
  respond = (c) => {
    if (c.path === '/api/v1/auth/login') return { status: 200, body: { status: 'AUTHENTICATED', tokens: pair(1, 0) } };
    if (c.path === '/api/v1/auth/refresh') return { status: 401, body: { status: 401, code: 'REFRESH_TOKEN_EXPIRED' } };
    return { status: 200, body: me(['STUDENT']) };
  };
  await expect(session.signIn('elif@ogr.demo.edu.tr', 'Pruvision2026')).rejects.toThrow();
  expect(session.getState().phase).toBe('signedOut');
  expect(sent('/me')).toBeUndefined();
});

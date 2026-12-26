// Instructor flows on the real routes (src/app) against a fake API: the
// broadcaster with its class list and how it is left when the session ends,
// and a review opened from the session summary. Same fakes as app.test.tsx.

import { fireEvent, renderRouter, screen, type RenderRouterResult } from 'expo-router/testing-library';

import { session as auth } from '@/lib/auth/session';

jest.setTimeout(30_000);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-secure-store', () => {
  const values = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    getItemAsync: jest.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void values.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void values.delete(key)),
  };
});
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `0193a6c2-0000-7000-8000-${String(++n).padStart(12, '0')}` };
});
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => ({ changes: 0, lastInsertRowId: 0 })),
    getAllAsync: jest.fn(async () => []),
    getFirstAsync: jest.fn(async () => null),
    withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => fn()),
  })),
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn() }));
jest.mock('react-native-ble-manager', () => {
  const subscription = () => ({ remove: jest.fn() });
  return {
    __esModule: true,
    default: {
      start: jest.fn(async () => undefined),
      checkState: jest.fn(async () => 'on'),
      scan: jest.fn(async () => undefined),
      stopScan: jest.fn(async () => undefined),
      onDiscoverPeripheral: jest.fn(subscription),
      onDidUpdateState: jest.fn(subscription),
      onStopScan: jest.fn(subscription),
    },
    BleScanMode: { LowLatency: 2, Balanced: 1 },
    BleScanMatchMode: { Aggressive: 1 },
    BleScanCallbackType: { AllMatches: 1 },
    BleScanMatchCount: { MaxAdvertisements: 3 },
  };
});
jest.mock('@modules/ble-advertiser', () => ({
  __esModule: true,
  default: {
    prepare: jest.fn(async () => 'poweredOn'),
    start: jest.fn(async () => undefined),
    stop: jest.fn(async () => undefined),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

// ---- fake API ----

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

const session = (over: Record<string, unknown> = {}) => ({
  id: '0193a5f0-1111-7aaa-8bbb-000000000001',
  courseId: 'c1',
  courseCode: 'COMP4902',
  courseTitle: 'Graduation Project',
  roomId: 'r1',
  roomName: 'B-204',
  instructorUserId: 'u-kaya',
  instructorName: 'Dr. Kaya',
  enrolledCount: 42,
  startsAt: minutes(-15),
  endsAt: minutes(25),
  state: 'ACTIVE',
  masterType: 'PHYSICAL',
  operatorUserId: null,
  additionalEvidenceEnabled: true,
  planVersion: 1,
  version: 3,
  policy: { windowCount: 4, requiredCount: 3, toleranceMinutes: 5, additionalEvidenceAllowed: true },
  windows: [
    { index: 1, startsAt: minutes(-15), endsAt: minutes(-5) },
    { index: 2, startsAt: minutes(-5), endsAt: minutes(5) },
    { index: 3, startsAt: minutes(5), endsAt: minutes(15) },
    { index: 4, startsAt: minutes(15), endsAt: minutes(25) },
  ],
  startedAt: minutes(-15),
  endedAt: null,
  cancelledAt: null,
  cancelReason: null,
  ...over,
});

const record = {
  recordId: 'rec1',
  sessionId: '0193a5f0-1111-7aaa-8bbb-000000000001',
  sessionStartsAt: minutes(-15),
  courseId: 'c1',
  courseCode: 'COMP4902',
  studentUserId: 'u-elif',
  studentName: 'Elif Demir',
  memberNumber: '22COMP1001',
  status: 'PENDING',
  validWindows: [1],
  validWindowCount: 1,
  evaluatedAt: null,
  version: 1,
};

const pair = { tokenType: 'Bearer', accessToken: 'a1', accessTokenExpiresIn: 900, refreshToken: 'r1', refreshTokenExpiresAt: minutes(60 * 24) };
const me = (roles: string[], userId: string, fullName: string) => ({
  userId,
  email: 'x@demo.edu.tr',
  fullName,
  locale: null,
  institution: { id: 'i1', name: 'Demo Üniversitesi' },
  membershipId: 'm1',
  roles,
  platformRoles: [],
  phoneBound: true,
});

type Route = (body: unknown, method: string, url: URL) => unknown;
let routes: Record<string, Route> = {};
const requests: string[] = [];

// expo replaces the global Response too, so answers are plain objects with
// what openapi-fetch reads.
// Relative to the project root, where Jest runs.
const APP = './src/app';

function reply(status: number, body?: unknown): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json', 'content-length': String(text.length) }),
    json: async () => JSON.parse(text),
    text: async () => text,
  } as unknown as Response;
}

const fakeFetch = jest.fn(async (url: string, init: RequestInit) => {
  const key = `${init.method ?? 'GET'} ${new URL(url).pathname.replace('/api/v1', '')}`;
  requests.push(key);
  const route = routes[key];
  if (!route) return reply(404, { status: 404, code: 'NOT_FOUND' });
  const result = route(typeof init.body === 'string' ? JSON.parse(init.body) : undefined, init.method ?? 'GET', new URL(url));
  return reply(result === undefined ? 204 : 200, result);
});

/** Loading the routes installs expo's global fetch (expo/fetch), so the fake goes in afterwards. */
let app: RenderRouterResult;
async function start() {
  app = await renderRouter(APP, { initialUrl: '/' });
  globalThis.fetch = fakeFetch as unknown as typeof fetch;
}


afterEach(async () => {
  await auth.signOut();
  requests.length = 0;
});


const ID = '0193a5f0-1111-7aaa-8bbb-000000000001';

async function signIn() {
  await start();
  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'kaya@demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));
}

/** Names of the routes of the navigator that holds the focused screen, from the root down. */
function stacks(): string[][] {
  const out: string[][] = [];
  let state = app.getRouterState();
  while (state) {
    out.push(state.routes.map((r) => r.name));
    state = state.routes[state.index ?? 0]?.state as typeof state;
  }
  return out;
}

it('shows who checked in while the phone broadcasts and returns to the summary when the session ends', async () => {
  // Switched to the phone by an administrator: nobody is the operator yet.
  let current = session({ masterType: 'MOBILE', operatorUserId: null });
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['INSTRUCTOR'], 'u-kaya', 'Dr. Mehmet Kaya'),
    'GET /sessions': (_b, _m, url) => (Date.parse(url.searchParams.get('from')!) > Date.now() ? [] : [current]),
    'GET /review-queue': () => ({ items: [], nextCursor: null }),
    [`GET /sessions/${ID}`]: () => current,
    [`GET /sessions/${ID}/plan`]: () => ({
      sessionId: ID,
      planVersion: 1,
      windows: current.windows.map((w) => ({ ...w, bleToken: `00112233445566778899aabbccddee0${w.index}` })),
    }),
    [`GET /sessions/${ID}/live`]: () => ({
      sessionId: ID,
      state: 'ACTIVE',
      enrolled: 2,
      records: { PENDING: 2 },
      windows: current.windows.map((w) => ({ ...w, studentsWithEvidence: 1 })),
    }),
    [`GET /sessions/${ID}/records`]: () => [
      record,
      { ...record, recordId: 'rec2', studentUserId: 'u-can', studentName: 'Can Yilmaz', validWindows: [], validWindowCount: 0 },
    ],
    'POST /auth/logout': () => undefined,
  };

  await signIn();

  // I01 → I03: an instructor of the course may broadcast although no operator is set.
  await fireEvent.press(await screen.findByLabelText('COMP4902 Graduation Project, live', {}, { timeout: 5000 }));
  expect(await screen.findByText('Keep PRUVISION open with the screen on while broadcasting.', {}, { timeout: 5000 })).toBeTruthy();
  expect(app.getPathname()).toBe(`/broadcast/${ID}`);

  // The class list is a sheet of the broadcaster; records are still pending,
  // so a student with evidence counts as checked in.
  await fireEvent.press(screen.getByText('Students'));
  expect(await screen.findByText('1 checked in · 1 not yet · 0 absent', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('Checking in')).toBeTruthy();
  expect(app.getPathname()).toBe(`/broadcast/${ID}`);
  await fireEvent.press(screen.getByText('Done'));

  // The session clock ends the session; the broadcaster polls every 5 s.
  current = session({ masterType: 'MOBILE', operatorUserId: null, state: 'ENDED', endedAt: minutes(0), version: 4 });
  expect(await screen.findByText('Session ended', {}, { timeout: 15_000 })).toBeTruthy();
  expect(app.getPathname()).toBe(`/sessions/${ID}`);
  // One set of tabs, and the summary sits on the Sessions list.
  expect(stacks()).toEqual([['__root'], ['(instructor)'], ['sessions'], ['index', '[id]']]);
});

it('returns to the session it was started from, without a second copy of it', async () => {
  const scheduled = { state: 'SCHEDULED', masterType: 'MOBILE', startsAt: minutes(1), endsAt: minutes(41), windows: [], policy: null, startedAt: null };
  let current = session(scheduled);
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['INSTRUCTOR'], 'u-kaya', 'Dr. Mehmet Kaya'),
    'GET /sessions': (_b, _m, url) => (Date.parse(url.searchParams.get('from')!) > Date.now() ? [] : [current]),
    'GET /review-queue': () => ({ items: [], nextCursor: null }),
    [`GET /sessions/${ID}`]: () => current,
    [`POST /sessions/${ID}/start`]: () => (current = session({ masterType: 'MOBILE', operatorUserId: 'u-kaya', version: 4 })),
    [`GET /sessions/${ID}/plan`]: () => ({
      sessionId: ID,
      planVersion: 1,
      windows: current.windows.map((w) => ({ ...w, bleToken: `00112233445566778899aabbccddee0${w.index}` })),
    }),
    [`GET /sessions/${ID}/records`]: () => [],
    'POST /auth/logout': () => undefined,
  };

  await signIn();
  await fireEvent.press(await screen.findByText('COMP4902', {}, { timeout: 5000 }));
  await fireEvent.press(await screen.findByText('Start session', {}, { timeout: 5000 }));
  expect(await screen.findByText('Keep PRUVISION open with the screen on while broadcasting.', {}, { timeout: 5000 })).toBeTruthy();
  expect(stacks()[1]).toEqual(['(instructor)', 'broadcast/[id]']);

  // A colleague ends the session.
  current = session({ masterType: 'MOBILE', operatorUserId: 'u-kaya', state: 'ENDED', endedAt: minutes(0), version: 5 });
  expect(await screen.findByText('Session ended', {}, { timeout: 15_000 })).toBeTruthy();
  expect(stacks()).toEqual([['__root'], ['(instructor)'], ['sessions'], ['index', '[id]']]);
});

it('opens a record from the summary inside the Sessions tab and asks for a reason of three characters', async () => {
  const ended = session({ state: 'ENDED', endedAt: minutes(-1), startsAt: minutes(-60), endsAt: minutes(-5), version: 5 });
  const inReview = { ...record, status: 'REVIEW_REQUIRED', evaluatedAt: minutes(-1) };
  const reviews: unknown[] = [];
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['INSTRUCTOR'], 'u-kaya', 'Dr. Mehmet Kaya'),
    'GET /sessions': (_b, _m, url) => (Date.parse(url.searchParams.get('from')!) > Date.now() ? [] : [ended]),
    'GET /review-queue': () => ({ items: [inReview], nextCursor: null }),
    [`GET /sessions/${ID}`]: () => ended,
    [`GET /sessions/${ID}/records`]: () => [inReview],
    'GET /records/rec1': () => ({ ...inReview, evidence: [], reviews: [] }),
    'POST /records/rec1/reviews': (body) => {
      reviews.push(body);
      return { ...inReview, status: 'MANUALLY_APPROVED', version: 2, evidence: [], reviews: [] };
    },
    'POST /auth/logout': () => undefined,
  };

  await signIn();
  await fireEvent.press(await screen.findByText('COMP4902', {}, { timeout: 5000 }));
  await fireEvent.press(await screen.findByText('Elif Demir', {}, { timeout: 5000 }));

  // I06 as a screen of the Sessions stack: Back leads to the summary.
  const reason = await screen.findByLabelText('Reason', {}, { timeout: 5000 });
  expect(app.getPathname()).toBe('/sessions/record/rec1');
  expect(stacks()[3]).toEqual(['index', 'summary/[id]', 'record/[recordId]']);

  // Two characters are refused by the API (3 to 500), so the button stays off.
  await fireEvent.changeText(reason, 'ok');
  await fireEvent.press(screen.getByText('Approve'));
  expect(reviews).toEqual([]);

  await fireEvent.changeText(reason, 'Seen in class');
  await fireEvent.press(screen.getByText('Approve'));
  expect(await screen.findByText('Session ended', {}, { timeout: 5000 })).toBeTruthy();
  expect(reviews).toEqual([{ decision: 'APPROVED', reason: 'Seen in class' }]);
  expect(app.getPathname()).toBe(`/sessions/summary/${ID}`);
});

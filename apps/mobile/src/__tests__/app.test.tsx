// The real routes (src/app) against a fake API: sign-in, onboarding, the
// student's live session, and the instructor's membership choice and session
// control. Bluetooth, SQLite and the keychain are replaced by fakes.

import { fireEvent, renderRouter, screen, testRouter } from 'expo-router/testing-library';

import { session as auth } from '@/lib/auth/session';
import { collector } from '@/lib/evidence/collector';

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
// A second class of today, whatever the time: two hours ahead, or late in the
// evening (when that is already tomorrow) three hours back.
const OTHER_CLASS = new Date(Date.now() + 120 * 60_000).getDate() === new Date().getDate() ? 120 : -180;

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
async function start() {
  await renderRouter(APP, { initialUrl: '/' });
  globalThis.fetch = fakeFetch as unknown as typeof fetch;
}


afterEach(async () => {
  await collector.stop();
  await auth.signOut();
  requests.length = 0;
});

it('takes a student from sign-in to the live session', async () => {
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['STUDENT'], 'u-elif', 'Elif Demir'),
    'GET /me/schedule': () => [session(), session({ id: 's2', courseCode: 'MATH1101', courseTitle: 'Calculus I', startsAt: minutes(OTHER_CLASS), endsAt: minutes(OTHER_CLASS + 50), state: 'SCHEDULED', masterType: 'MOBILE', windows: [], policy: null })],
    'GET /me/notifications/unread-count': () => ({ unread: 2 }),
    'GET /me/attendance/records': () => ({ items: [record], nextCursor: null }),
    'GET /sessions/0193a5f0-1111-7aaa-8bbb-000000000001': () => session(),
    'POST /auth/logout': () => undefined,
  };

  await start();

  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'elif@ogr.demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));

  // M02 once, then S01.
  await fireEvent.press(await screen.findByText('Continue', {}, { timeout: 5000 }));
  expect(await screen.findByLabelText('COMP4902 Graduation Project, live', {}, { timeout: 5000 })).toBeTruthy();
  // Today shows whether attendance is taken, not the windows (those are on S03).
  expect(screen.getByText('Recording your attendance')).toBeTruthy();
  expect(screen.queryByText(/windows/)).toBeNull();
  expect(screen.getByLabelText(/^MATH1101 Calculus I, \d\d:\d\d, room B-204$/)).toBeTruthy();

  // S03: windows, policy and the QR entry point.
  await fireEvent.press(screen.getByLabelText('COMP4902 Graduation Project, live'));
  expect(await screen.findByText('VERIFICATION WINDOWS', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('Window 1')).toBeTruthy();
  expect(screen.getByText('Recorded')).toBeTruthy();
  expect(screen.getByText('Listening')).toBeTruthy();
  expect(screen.getByText('3 of 4 windows')).toBeTruthy();
  expect(screen.getByText('Add evidence')).toBeTruthy();
  expect(screen.queryByText(/absent/i)?.props.children).toMatch(/never mark you absent/);
});

it('lets an instructor choose a membership and open a session', async () => {
  routes = {
    'POST /auth/login': () => ({
      status: 'CONTEXT_SELECTION_REQUIRED',
      selectionToken: 'sel',
      contexts: [
        { scope: 'INSTITUTION', institutionId: 'i1', institutionName: 'Demo Üniversitesi', roles: ['INSTRUCTOR'], platformRoles: [] },
        { scope: 'INSTITUTION', institutionId: 'i2', institutionName: 'İkinci Üniversite', roles: ['INSTRUCTOR'], platformRoles: [] },
      ],
    }),
    'POST /auth/select-context': () => pair,
    'GET /me': () => me(['INSTRUCTOR'], 'u-kaya', 'Dr. Mehmet Kaya'),
    // Today only; the coming week (I01 "Coming up") is empty.
    'GET /sessions': (_b, _m, url) =>
      Date.parse(url.searchParams.get('from')!) > Date.now() ? [] : [session({ id: 's9', state: 'SCHEDULED', masterType: 'MOBILE', startsAt: minutes(10), endsAt: minutes(60), windows: [], policy: null })],
    'GET /review-queue': () => ({ items: [record], nextCursor: null }),
    'GET /sessions/s9': () => session({ id: 's9', state: 'SCHEDULED', masterType: 'MOBILE', startsAt: minutes(10), endsAt: minutes(60), windows: [], policy: null }),
    'GET /courses/c1/policy': () => ({
      courseId: 'c1',
      source: 'SYSTEM',
      version: 0,
      rules: { windowCount: 4, requiredCount: 3, toleranceMinutes: 5, additionalEvidenceAllowed: true },
      limits: { windowCountMin: 2, windowCountMax: 8, toleranceMinutesMax: 15 },
    }),
    'POST /auth/logout': () => undefined,
  };

  await start();
  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'kaya@demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));

  // M03 lists both memberships.
  expect(await screen.findByText('Choose account', {}, { timeout: 5000 })).toBeTruthy();
  await fireEvent.press(screen.getByText('İkinci Üniversite'));

  // I01, then I02.
  expect(await screen.findByText('COMP4902', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('1 record needs review')).toBeTruthy();
  expect(requests).toContain('POST /auth/select-context');
  await fireEvent.press(screen.getByText('COMP4902'));
  expect(await screen.findByText('Start session', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('4 · 3 required')).toBeTruthy();
  expect(screen.getByText('Mobile Master')).toBeTruthy();
});

it('lets an instructor handle a failing device and mark a student by hand', async () => {
  const id = '0193a5f0-1111-7aaa-8bbb-000000000001';
  const marks: unknown[] = [];
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['INSTRUCTOR'], 'u-kaya', 'Dr. Mehmet Kaya'),
    'GET /sessions': (_b, _m, url) => (Date.parse(url.searchParams.get('from')!) > Date.now() ? [] : [session()]),
    'GET /review-queue': () => ({ items: [], nextCursor: null }),
    [`GET /sessions/${id}`]: () => session(),
    [`GET /sessions/${id}/live`]: () => ({
      sessionId: id,
      state: 'ACTIVE',
      enrolled: 42,
      records: { PENDING: 41, VERIFIED: 1 },
      windows: session().windows.map((w) => ({ ...w, studentsWithEvidence: 1 })),
    }),
    [`GET /sessions/${id}/device`]: () => ({
      id: 'd1',
      serialNumber: 'PM-S3-4B1FC4',
      roomName: 'B-204',
      state: 'BROADCASTING',
      online: false,
      lastSeenAt: minutes(-20),
      firmwareVersion: '0.4.0',
      timeSource: 'NTP',
      openAlerts: ['DEVICE_OFFLINE'],
    }),
    [`GET /sessions/${id}/records`]: () => [record],
    'POST /records/rec1/marks': (body) => {
      marks.push(body);
      return { ...record, status: 'MANUALLY_APPROVED', version: 2, evidence: [], reviews: [] };
    },
    'POST /auth/logout': () => undefined,
  };

  await start();
  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'kaya@demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));

  // I01 → I02: the silent classroom device is flagged with a way out.
  await fireEvent.press(await screen.findByLabelText('COMP4902 Graduation Project, live', {}, { timeout: 5000 }));
  expect(await screen.findByText(/classroom device is not reporting/, {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('Use my phone instead')).toBeTruthy();
  expect(screen.getByText('Not reporting')).toBeTruthy();

  // I09: Elif's phone saw one window; she is in class, so she is marked present.
  await fireEvent.press(screen.getByText('Students'));
  await fireEvent.press(await screen.findByText('Elif Demir', {}, { timeout: 5000 }));
  await fireEvent.press(await screen.findByText('Present, phone not with them'));
  await fireEvent.press(screen.getByText('Mark present'));
  await screen.findByText('Elif Demir');
  expect(marks).toEqual([{ present: true, reason: 'Present, phone not with them' }]);
});

it('opens an alert inside the Alerts tab, with a way back, and leaves the other tabs whole', async () => {
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['STUDENT'], 'u-elif', 'Elif Demir'),
    'GET /me/schedule': () => [session()],
    'GET /me/notifications/unread-count': () => ({ unread: 1 }),
    'GET /me/notifications': () => ({
      items: [
        {
          id: 'n1',
          type: 'REVIEW_DECIDED',
          title: 'Attendance approved',
          body: 'COMP4902, 9 Nov, 09:00. Reason: Was in class',
          refs: { recordId: 'rec1', sessionId: record.sessionId },
          readAt: null,
          createdAt: minutes(-5),
        },
      ],
      nextCursor: null,
    }),
    'POST /me/notifications/n1/read': () => undefined,
    'GET /me/attendance/records': () => ({ items: [record], nextCursor: null }),
    'GET /me/attendance/records/rec1': () => ({
      ...record,
      status: 'MANUALLY_APPROVED',
      evidence: [],
      reviews: [{ decision: 'APPROVED', reason: 'Was in class', reviewerUserId: 'u-kaya', decidedAt: minutes(-6) }],
    }),
    'GET /me/attendance': () => [
      { courseId: 'c1', courseCode: 'COMP4902', courseTitle: 'Graduation Project', counts: { MANUALLY_APPROVED: 1 }, attendanceRatio: 1 },
    ],
    'GET /sessions/0193a5f0-1111-7aaa-8bbb-000000000001': () => session(),
    'POST /auth/logout': () => undefined,
  };

  await auth.setOnboarded();
  await start();
  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'elif@ogr.demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));
  await screen.findByLabelText('COMP4902 Graduation Project, live', {}, { timeout: 5000 });

  // S07 → S06, before the Attendance tab was ever opened.
  await fireEvent.press(screen.getByLabelText('Alerts, 1 new'));
  await fireEvent.press(await screen.findByText('Attendance approved', {}, { timeout: 5000 }));
  expect(await screen.findByText('Approved by your instructor', {}, { timeout: 5000 })).toBeTruthy();
  expect(requests).toContain('POST /me/notifications/n1/read');

  // The record is on top of the list of alerts, not alone in another tab.
  expect(testRouter.canGoBack()).toBe(true);
  await testRouter.back();
  expect(await screen.findByText('Attendance approved')).toBeTruthy();

  // S05 still opens on its list.
  await fireEvent.press(screen.getByLabelText('Attendance'));
  expect(await screen.findByText('All courses', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('COMP4902 Graduation Project')).toBeTruthy();
});

it('leaves nothing behind the tabs after switching role in Settings', async () => {
  routes = {
    'POST /auth/login': () => ({ status: 'AUTHENTICATED', tokens: pair }),
    'GET /me': () => me(['STUDENT', 'INSTRUCTOR'], 'u-deniz', 'Deniz Aksoy'),
    'GET /me/schedule': () => [session()],
    'GET /me/notifications/unread-count': () => ({ unread: 0 }),
    'GET /me/attendance/records': () => ({ items: [record], nextCursor: null }),
    'GET /sessions': () => [],
    'GET /review-queue': () => ({ items: [], nextCursor: null }),
    'POST /auth/logout': () => undefined,
  };

  await auth.setOnboarded();
  await start();
  await fireEvent.changeText(await screen.findByLabelText('Institutional e-mail', {}, { timeout: 5000 }), 'deniz@demo.edu.tr');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'Pruvision2026');
  await fireEvent.press(screen.getByText('Sign in'));

  // Two roles in one membership: M03, then S01 as a student.
  await fireEvent.press(await screen.findByText('Student', {}, { timeout: 5000 }));
  await screen.findByLabelText('COMP4902 Graduation Project, live', {}, { timeout: 5000 });

  // Account → Switch account → Instructor.
  await fireEvent.press(screen.getByLabelText('Account'));
  await fireEvent.press(await screen.findByText('Switch account', {}, { timeout: 5000 }));
  await fireEvent.press(await screen.findByText('Instructor', {}, { timeout: 5000 }));

  // I01 is the only screen: no Account sheet underneath to fall back to.
  await screen.findAllByText('Sessions', {}, { timeout: 5000 });
  expect(testRouter.canGoBack()).toBe(false);
});

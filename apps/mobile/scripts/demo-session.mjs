// Creates a timetable slot that starts in a few minutes today, so the app can
// be tried on phones (development data from `pnpm prisma:seed`).
//
//   node apps/mobile/scripts/demo-session.mjs --mode MOBILE --in 3 --minutes 16
//   node apps/mobile/scripts/demo-session.mjs --mode PHYSICAL --room B-204
//   node apps/mobile/scripts/demo-session.mjs --delete <courseId>/<slotId>
//
// Signs in as the seeded admin. A slot must last at least one minute per
// window; adding it creates today's session at once (api-design §7.3).
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    api: { type: 'string', default: process.env.API_URL ?? 'http://localhost:3000' },
    admin: { type: 'string', default: 'ayse@demo.edu.tr' },
    password: { type: 'string', default: 'Pruvision2026' },
    course: { type: 'string', default: 'COMP4902' },
    room: { type: 'string' },
    mode: { type: 'string', default: 'MOBILE' },
    in: { type: 'string', default: '3' },
    minutes: { type: 'string', default: '16' },
    delete: { type: 'string' },
  },
});

async function request(method, path, { token, body } = {}) {
  const res = await fetch(`${args.api}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'accept-language': 'en',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data?.code ?? ''} ${data?.detail ?? data?.title ?? ''}`);
  return data;
}

async function signIn() {
  const login = await request('POST', '/auth/login', { body: { email: args.admin, password: args.password } });
  if (login.status === 'AUTHENTICATED') return login.tokens.accessToken;
  const context = login.contexts.find((c) => c.roles.includes('INSTITUTION_ADMIN'));
  const tokens = await request('POST', '/auth/select-context', {
    body: { selectionToken: login.selectionToken, scope: 'INSTITUTION', institutionId: context.institutionId },
  });
  return tokens.accessToken;
}

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const token = await signIn();

if (args.delete) {
  const [courseId, slotId] = args.delete.split('/');
  await request('DELETE', `/courses/${courseId}/timetable-slots/${slotId}`, { token });
  console.log('Slot deleted; its upcoming sessions are gone.');
  process.exit(0);
}

const mode = args.mode.toUpperCase();
const courses = await request('GET', `/courses?q=${encodeURIComponent(args.course)}`, { token });
const course = courses.items.find((c) => c.code === args.course);
if (!course) throw new Error(`No course ${args.course}`);
const instructor = course.instructors[0];
if (!instructor) throw new Error(`${args.course} has no instructor`);

const roomName = args.room ?? (mode === 'PHYSICAL' ? 'B-204' : 'A-110');
const rooms = await request('GET', `/rooms?q=${encodeURIComponent(roomName)}`, { token });
const room = rooms.items.find((r) => r.name === roomName);
if (!room) throw new Error(`No room ${roomName}`);

// Slot times are in the institution's time zone; this Mac runs in it (Europe/Istanbul).
const start = new Date(Date.now() + Number(args.in) * 60_000);
const end = new Date(start.getTime() + Number(args.minutes) * 60_000);
const dayOfWeek = ((start.getDay() + 6) % 7) + 1;
const slot = await request('POST', `/courses/${course.id}/timetable-slots`, {
  token,
  body: {
    dayOfWeek,
    startTime: hhmm(start),
    endTime: hhmm(end),
    roomId: room.id,
    instructorUserId: instructor.userId,
    masterType: mode,
  },
});

console.log(`${course.code} ${hhmm(start)}–${hhmm(end)} in ${room.name}, ${mode === 'MOBILE' ? 'Mobile Master' : 'Physical Master'}`);
console.log(`Instructor ${instructor.fullName}; next session ${slot.nextSessionAt}`);
console.log(`Remove it afterwards: node apps/mobile/scripts/demo-session.mjs --delete ${course.id}/${slot.id}`);

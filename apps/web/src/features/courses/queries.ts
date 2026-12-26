import 'server-only';
import { api, unwrap } from '@/lib/api/client';
import { TIME_ZONE } from '@/lib/format';

/** W04 / UC-12 */
export async function listTerms() {
  const client = await api();
  const terms = unwrap(await client.GET('/api/v1/terms'));
  return [...terms].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
}

/**
 * The term a page shows when none is chosen: the one running today, else the
 * next one to start, else the one that ended last. (Not simply the newest:
 * next semester's term is usually created while this one is still running.)
 */
export function defaultTerm<T extends { startsOn: string; endsOn: string }>(
  terms: T[],
  now = new Date(),
): T | undefined {
  const today = now.toLocaleDateString('en-CA', { timeZone: TIME_ZONE }); // YYYY-MM-DD
  const byStart = [...terms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return (
    byStart.findLast((t) => t.startsOn <= today && today <= t.endsOn) ??
    byStart.find((t) => t.startsOn > today) ??
    [...terms].sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0]
  );
}

export async function getTerm(id: string) {
  const client = await api();
  const [term, holidays] = await Promise.all([
    client.GET('/api/v1/terms/{id}', { params: { path: { id } } }).then(unwrap),
    client.GET('/api/v1/terms/{id}/calendar-exceptions', { params: { path: { id } } }).then(unwrap),
  ]);
  return { term, holidays };
}

export async function listCourses(filter: { termId?: string; q?: string; cursor?: string }) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/courses', {
      params: {
        query: {
          limit: 50,
          ...(filter.termId && { termId: filter.termId }),
          ...(filter.q && { q: filter.q }),
          ...(filter.cursor && { cursor: filter.cursor }),
        },
      },
    }),
  );
}

export async function getCourse(id: string) {
  const client = await api();
  const path = { params: { path: { id } } };
  const byCourse = { params: { path: { courseId: id } } };
  const [course, slots, enrollments] = await Promise.all([
    client.GET('/api/v1/courses/{id}', path).then(unwrap),
    client.GET('/api/v1/courses/{courseId}/timetable-slots', byCourse).then(unwrap),
    listEnrollments(id),
  ]);
  return { course, slots, enrollments };
}

/** Everyone enrolled in the course; the API pages by 200 (up to 2,000 here). */
async function listEnrollments(courseId: string) {
  const client = await api();
  const items = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const result = unwrap(
      await client.GET('/api/v1/courses/{courseId}/enrollments', {
        params: { path: { courseId }, query: { limit: 200, status: 'ENROLLED', ...(cursor && { cursor }) } },
      }),
    );
    items.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

export async function listRooms() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/rooms', { params: { query: { limit: 200 } } })).items.sort((a, b) =>
    a.name.localeCompare(b.name, 'tr'),
  );
}

export async function getRoom(id: string, termId?: string) {
  const client = await api();
  const [room, slots] = await Promise.all([
    client.GET('/api/v1/rooms/{id}', { params: { path: { id } } }).then(unwrap),
    client
      .GET('/api/v1/rooms/{roomId}/timetable', {
        params: { path: { roomId: id }, query: termId ? { termId } : {} },
      })
      .then(unwrap),
  ]);
  return { room, slots };
}

export interface Member {
  id: string;
  name: string;
  number: string | null;
  /** Invited members can teach and be enrolled: the SIS synchronisation adds people before they accept. */
  invited: boolean;
}

/**
 * Members with a role, for pickers: active and invited, never deactivated.
 * The API returns at most 200 at a time (not in name order), so `more` says
 * that some are missing and `q` (name, e-mail or number) finds them.
 */
export async function listMembers(
  role: 'STUDENT' | 'INSTRUCTOR',
  q?: string,
): Promise<{ items: Member[]; more: boolean }> {
  const client = await api();
  const page = unwrap(
    await client.GET('/api/v1/users', { params: { query: { limit: 200, role, ...(q && { q }) } } }),
  );
  const items = page.items
    .filter((u) => u.status !== 'INACTIVE')
    .map((u) => ({
      id: u.userId,
      name: u.fullName,
      number: u.memberNumber ?? null,
      invited: u.status === 'INVITED',
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { items, more: Boolean(page.nextCursor) };
}

/** Whether these members are invited or deactivated; for people a picker did not list. */
export async function memberStatuses(userIds: string[]) {
  const client = await api();
  const found = await Promise.all(
    userIds.map(async (userId) => {
      const result = await client.GET('/api/v1/users/{userId}', { params: { path: { userId } } });
      return [userId, result.data?.status ?? null] as const;
    }),
  );
  return new Map(found);
}

/** The course's next sessions (a running one included), to see what slot changes did. */
export async function upcomingSessions(courseId: string, now = new Date()) {
  const client = await api();
  const sessions = unwrap(
    await client.GET('/api/v1/sessions', {
      params: {
        query: {
          courseId,
          from: new Date(now.getTime() - 12 * 3_600_000).toISOString(),
          to: new Date(now.getTime() + 60 * 86_400_000).toISOString(),
        },
      },
    }),
  );
  return sessions.filter((s) => Date.parse(s.endsAt) > now.getTime() && s.state !== 'ENDED').slice(0, 6);
}

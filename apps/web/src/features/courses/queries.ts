import 'server-only';
import { api, unwrap } from '@/lib/api/client';

/** W04 / UC-12 */
export async function listTerms() {
  const client = await api();
  const terms = unwrap(await client.GET('/api/v1/terms'));
  return [...terms].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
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
    client
      .GET('/api/v1/courses/{courseId}/enrollments', {
        params: { path: { courseId: id }, query: { limit: 200, status: 'ENROLLED' } },
      })
      .then(unwrap),
  ]);
  return { course, slots, enrollments: enrollments.items };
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

/** Active members with a role, for pickers (first 200 by name). */
export async function listMembers(role: 'STUDENT' | 'INSTRUCTOR') {
  const client = await api();
  const page = unwrap(
    await client.GET('/api/v1/users', { params: { query: { limit: 200, role, status: 'ACTIVE' } } }),
  );
  return page.items
    .map((u) => ({ id: u.userId, name: u.fullName, number: u.memberNumber }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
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

import 'server-only';
import { api, unwrap } from '@/lib/api/client';

export type RoleFilter = 'all' | 'students' | 'instructors' | 'admins';

const ROLE_BY_FILTER = {
  students: 'STUDENT',
  instructors: 'INSTRUCTOR',
  admins: 'INSTITUTION_ADMIN',
} as const;

export function parseRoleFilter(value: unknown): RoleFilter {
  return value === 'students' || value === 'instructors' || value === 'admins' ? value : 'all';
}

/** W03 / UC-11: one page of the institution's members. */
export async function listUsers(filter: { role: RoleFilter; q?: string; cursor?: string }) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/users', {
      params: {
        query: {
          limit: 50,
          ...(filter.role !== 'all' && { role: ROLE_BY_FILTER[filter.role] }),
          ...(filter.q && { q: filter.q }),
          ...(filter.cursor && { cursor: filter.cursor }),
        },
      },
    }),
  );
}

export async function getUser(userId: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/users/{userId}', { params: { path: { userId } } }));
}

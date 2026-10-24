import 'server-only';
import { api, unwrap } from '@/lib/api/client';

/** W10 / UC-17 */
export async function institutionReport(termId?: string) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/reports/institution', { params: { query: termId ? { termId } : {} } }),
  );
}

/** UC-10 */
export async function courseReport(courseId: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/reports/courses/{courseId}', { params: { path: { courseId } } }));
}

export async function listExports() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/reports/exports'));
}

export async function retention() {
  const client = await api();
  const [settings, runs] = await Promise.all([
    client.GET('/api/v1/institution/settings').then(unwrap),
    client.GET('/api/v1/retention/runs').then(unwrap),
  ]);
  return { settings, runs };
}

export async function auditLog(filter: { action?: string; cursor?: string }) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/audit-log', {
      params: {
        query: {
          limit: 50,
          ...(filter.action && { action: filter.action }),
          ...(filter.cursor && { cursor: filter.cursor }),
        },
      },
    }),
  );
}

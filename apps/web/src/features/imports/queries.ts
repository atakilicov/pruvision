import 'server-only';
import { api, unwrap } from '@/lib/api/client';

/** W05 / UC-13 */
export async function listImports() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/imports'));
}

export async function getImport(id: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/imports/{id}', { params: { path: { id } } }));
}

/** W06: rows that will not be imported, with their problems. */
export async function problemRows(id: string) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/imports/{id}/rows', {
      params: { path: { id }, query: { status: 'INVALID', limit: 100 } },
    }),
  );
}

export async function listApiKeys() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/integrations/api-keys'));
}

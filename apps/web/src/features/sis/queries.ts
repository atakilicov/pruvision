import 'server-only';
import { api, unwrap } from '@/lib/api/client';

/** W06 / UC-13 (extended): the institution's connection to its student information system. */
export async function getConnection() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/integrations/sis'));
}

/** Terms of the SIS with their links; asks the SIS, so it can be slow or carry an error. */
export async function listSisTerms() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/integrations/sis/terms'));
}

export async function listSections() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/integrations/sis/sections'));
}

/** Attendance that is waiting or was given up; delivered sessions are only counted. */
export async function listOpenPushes() {
  const client = await api();
  const [failed, pending] = await Promise.all([
    client.GET('/api/v1/integrations/sis/pushes', { params: { query: { status: 'FAILED' } } }),
    client.GET('/api/v1/integrations/sis/pushes', { params: { query: { status: 'PENDING' } } }),
  ]);
  return [...unwrap(failed), ...unwrap(pending)];
}

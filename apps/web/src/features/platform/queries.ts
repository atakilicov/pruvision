import 'server-only';
import { cache } from 'react';
import { api, unwrap } from '@/lib/api/client';

/** The fleet across institutions, read once per request (the shell's device shows it too). */
export const fleetOverview = cache(async () => {
  const client = await api();
  return unwrap(await client.GET('/api/v1/platform/fleet'));
});

/** P01 / UC-18 */
export async function overview() {
  const client = await api();
  const [health, fleet] = await Promise.all([
    client.GET('/api/v1/platform/health').then(unwrap),
    fleetOverview(),
  ]);
  return { health, fleet };
}

/** P02 / UC-19 */
export async function listInstitutions() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/platform/institutions'));
}

export async function getInstitution(id: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/platform/institutions/{id}', { params: { path: { id } } }));
}

/** P03 / UC-18 */
export async function firmware() {
  const client = await api();
  const [releases, devices] = await Promise.all([
    client.GET('/api/v1/platform/firmware-releases').then(unwrap),
    client.GET('/api/v1/platform/fleet/devices').then(unwrap),
  ]);
  return { releases, devices };
}

export async function getRollout(id: string) {
  const client = await api();
  const [rollout, devices] = await Promise.all([
    client.GET('/api/v1/platform/firmware-rollouts/{id}', { params: { path: { id } } }).then(unwrap),
    client.GET('/api/v1/platform/fleet/devices').then(unwrap),
  ]);
  return { rollout, devices };
}

export async function listStaff() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/platform/admins'));
}

export async function platformSettings() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/platform/settings'));
}

export async function platformAudit(cursor?: string) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/platform/audit-log', {
      params: { query: { limit: 50, ...(cursor && { cursor }) } },
    }),
  );
}

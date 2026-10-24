import 'server-only';
import { api, unwrap } from '@/lib/api/client';

/** W09 / UC-16 */
export async function loadPolicy() {
  const client = await api();
  const [policy, versions] = await Promise.all([
    client.GET('/api/v1/policies/default').then(unwrap),
    client.GET('/api/v1/policies/default/versions').then(unwrap),
  ]);
  return { policy, versions };
}

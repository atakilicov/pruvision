import 'server-only';
import type { Schema } from '@pruvision/contracts';
import { cache } from 'react';
import { api, unwrap } from '../api/client';

export type CurrentUser = Schema<'MeResponse'>;

/** Data Access Layer: the signed-in user, read once per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const client = await api();
  return unwrap(await client.GET('/api/v1/me'));
});

export function isInstitutionAdmin(user: CurrentUser): boolean {
  return user.institution !== null && user.roles.includes('INSTITUTION_ADMIN');
}

'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { text, type ActionState } from '@/lib/forms/action-state';
import { ACCESS_COOKIE, apiBaseUrl } from '@/lib/session/tokens';
import { FAILURES } from './labels';

const ENTITIES = ['USERS', 'COURSES', 'ROOMS', 'ENROLLMENTS'];

/** UC-13 steps 1–3: the API reads the file and proposes a mapping. */
export async function uploadImport(_state: ActionState, form: FormData): Promise<ActionState> {
  const entityType = text(form, 'entityType');
  const file = form.get('file');
  const fieldErrors: Record<string, string> = {};
  if (!ENTITIES.includes(entityType)) fieldErrors.entityType = 'Choose what the file contains.';
  if (!(file instanceof File) || file.size === 0) fieldErrors.file = 'Choose a .csv or .xlsx file.';
  else if (file.size > 10 * 1024 * 1024) fieldErrors.file = 'The file is larger than 10 MB.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  // Multipart goes through fetch: openapi-fetch would serialise the body as JSON.
  const body = new FormData();
  body.set('entityType', entityType);
  body.set('file', file as File, (file as File).name);
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) redirect('/sign-in');
  const response = await fetch(`${apiBaseUrl()}/api/v1/imports`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  const json = (await response.json().catch(() => null)) as { id?: string } | null;
  if (!response.ok || !json?.id) {
    const code = toProblem(json, response.status).code;
    return response.status === 413
      ? { fieldErrors: { file: 'The file is larger than 10 MB.' } }
      : { fieldErrors: { file: FAILURES[code] ?? 'The file could not be uploaded. Try again.' } };
  }
  revalidatePath('/imports');
  redirect(`/imports/${json.id}`);
}

/** Step 4: confirm the mapping; validation runs in the background. */
export async function confirmMapping(
  id: string,
  columns: string[],
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const mapping = Object.fromEntries(columns.map((column, i) => [column, text(form, `col-${i}`) || null]));
  const client = await api();
  const result = await client.PUT('/api/v1/imports/{id}/mapping', {
    params: { path: { id } },
    body: { mapping },
  });
  if (!result.data) {
    const problem = toProblem(result.error, result.response.status);
    if (problem.code === 'MAPPING_INVALID') {
      const violations = (problem.details?.violations ?? []) as { code: string; field?: string }[];
      const missing = violations.filter((v) => v.code === 'REQUIRED_FIELD_MISSING').map((v) => v.field);
      const twice = violations.filter((v) => v.code === 'FIELD_MAPPED_TWICE').map((v) => v.field);
      return {
        error: [
          missing.length && `Choose a column for: ${missing.join(', ').replace(/\|/g, ' or ')}.`,
          twice.length && `Each field can be used once: ${twice.join(', ')}.`,
        ]
          .filter(Boolean)
          .join(' '),
      };
    }
    return { error: 'The mapping could not be saved.' };
  }
  revalidatePath(`/imports/${id}`);
  redirect(`/imports/${id}`);
}

/** Step 5; 4a when nothing is valid. */
export async function commitImport(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/imports/{id}/commit', { params: { path: { id } } });
  if (!result.data) {
    return toProblem(result.error, result.response.status).code === 'NOTHING_TO_COMMIT'
      ? { error: 'No row is valid. Correct the file and upload it again.' }
      : { error: 'The import could not be committed.' };
  }
  revalidatePath(`/imports/${id}`);
  revalidatePath('/imports');
  return { ok: true };
}

export async function cancelImport(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/imports/{id}/cancel', { params: { path: { id } } });
  if (!result.data) return { error: 'The import could not be cancelled.' };
  revalidatePath('/imports');
  redirect('/imports');
}

/** NFR-E1: a key for the institution's information system. */
export async function createApiKey(_state: ActionState, form: FormData): Promise<ActionState> {
  const name = text(form, 'name');
  if (!name)
    return { fieldErrors: { name: 'Name the system that will use the key, e.g. OBS nightly sync.' } };
  const client = await api();
  const result = await client.POST('/api/v1/integrations/api-keys', { body: { name } });
  if (!result.data) return { error: 'The key could not be created.' };
  revalidatePath('/imports');
  return { ok: true, message: result.data.key };
}

export async function revokeApiKey(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.DELETE('/api/v1/integrations/api-keys/{id}', { params: { path: { id } } });
  if (!result.response.ok) return { error: 'The key could not be revoked.' };
  revalidatePath('/imports');
  return { ok: true };
}

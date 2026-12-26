'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';
import { sisError } from './labels';

const PATH = '/imports/sis';

const SAVE_ERRORS: Record<string, { field: string; message: string }> = {
  SIS_BASE_URL_INVALID: {
    field: 'baseUrl',
    message: 'Enter the public https:// address of the SIS, without a user name or query.',
  },
  SIS_API_KEY_REQUIRED: { field: 'apiKey', message: 'Enter the API key for this address.' },
  SIS_API_KEY_INVALID: {
    field: 'apiKey',
    message: 'The key starts with emk_ and is printed once by the SIS.',
  },
  SIS_EMAIL_TEMPLATE_INVALID: {
    field: 'studentEmailTemplate',
    message: 'Write {studentNo} once, followed by @ and the domain, e.g. {studentNo}@ogr.example.edu.tr.',
  },
};

/** The key is write-only: an empty field keeps the stored one. */
export async function saveConnection(_state: ActionState, form: FormData): Promise<ActionState> {
  const baseUrl = text(form, 'baseUrl');
  const apiKey = text(form, 'apiKey');
  const studentEmailTemplate = text(form, 'studentEmailTemplate');
  const syncHourLocal = int(form, 'syncHourLocal');
  const options = form.getAll('options');
  const fieldErrors: Record<string, string> = {};
  if (!baseUrl) fieldErrors.baseUrl = 'Enter the address of the SIS.';
  if (!studentEmailTemplate)
    fieldErrors.studentEmailTemplate = SAVE_ERRORS.SIS_EMAIL_TEMPLATE_INVALID.message;
  if (
    syncHourLocal !== undefined &&
    (Number.isNaN(syncHourLocal) || syncHourLocal < 0 || syncHourLocal > 23)
  ) {
    fieldErrors.syncHourLocal = 'Enter an hour from 0 to 23.';
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const client = await api();
  const result = await client.PUT('/api/v1/integrations/sis', {
    body: {
      baseUrl,
      ...(apiKey && { apiKey }),
      studentEmailTemplate,
      ...(syncHourLocal !== undefined && { syncHourLocal }),
      enabled: options.includes('enabled'),
      inviteNewMembers: options.includes('inviteNewMembers'),
    },
  });
  if (!result.data) {
    const known = SAVE_ERRORS[toProblem(result.error, result.response.status).code];
    return known
      ? { fieldErrors: { [known.field]: known.message } }
      : { error: 'The connection could not be saved. Check the fields and try again.' };
  }
  revalidatePath(PATH);
  return { ok: true, message: 'Saved.' };
}

export async function testConnection(_state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/integrations/sis/test');
  revalidatePath(PATH);
  if (!result.data) return { error: sisError(toProblem(result.error, result.response.status).code) };
  if (result.data.error) return { error: sisError(result.data.error) };
  const count = result.data.terms.length;
  return { ok: true, message: `Connected. The SIS has ${count} ${count === 1 ? 'term' : 'terms'}.` };
}

/** `sisTerms` are the `year|semester` pairs shown in the form; each has a select named after it. */
export async function saveTermLinks(
  sisTerms: string[],
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const links = sisTerms.flatMap((key) => {
    const termId = text(form, `term:${key}`);
    const [year, ...semester] = key.split('|');
    return termId && termId !== 'none' ? [{ year: Number(year), semester: semester.join('|'), termId }] : [];
  });
  if (new Set(links.map((l) => l.termId)).size !== links.length) {
    return { error: 'A term can be linked to one SIS term only.' };
  }
  const client = await api();
  const result = await client.PUT('/api/v1/integrations/sis/terms', { body: { links } });
  if (!result.data) return { error: 'The links could not be saved.' };
  revalidatePath(PATH);
  return { ok: true, message: 'Saved. Run a synchronisation to bring the courses in.' };
}

export async function startSync(_state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/integrations/sis/sync');
  revalidatePath(PATH);
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return { error: code === 'SYNC_RUNNING' ? 'A synchronisation is running already.' : sisError(code) };
  }
  return { ok: true };
}

/** Applies a run that stopped before withdrawing many students. */
export async function confirmRun(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/integrations/sis/runs/{id}/confirm', {
    params: { path: { id } },
  });
  revalidatePath(PATH);
  if (!result.data) return { error: 'The run could not be applied. Start a new synchronisation.' };
  return { ok: true };
}

export async function mergeSections(_state: ActionState, form: FormData): Promise<ActionState> {
  const sectionKeys = form.getAll('sectionKeys').map(String);
  if (sectionKeys.length < 2) return { fieldErrors: { sectionKeys: 'Choose at least two sections.' } };
  const client = await api();
  const result = await client.POST('/api/v1/integrations/sis/sections/merge', { body: { sectionKeys } });
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return {
      error:
        code === 'COURSE_HAS_SESSIONS'
          ? 'One of these sections already has sessions as its own course. Sections can be merged before their first session only.'
          : code === 'COURSE_TERM_MISMATCH'
            ? 'Sections of different terms cannot be merged.'
            : 'The sections could not be merged.',
    };
  }
  // Students move with the next run; start it now.
  await client.POST('/api/v1/integrations/sis/sync');
  revalidatePath(PATH);
  revalidatePath('/courses');
  return { ok: true };
}

export async function retryPush(sessionId: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/integrations/sis/pushes/{sessionId}/retry', {
    params: { path: { sessionId } },
  });
  if (!result.response.ok) return { error: 'Could not be queued again.' };
  revalidatePath(PATH);
  return { ok: true, message: 'Queued.' };
}

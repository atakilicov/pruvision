'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';

/** UC-10 step 4 / UC-17: the file is produced in the background; the Exports tab shows it. */
export async function requestExport(
  scope: 'COURSE' | 'INSTITUTION',
  filters: { courseId?: string; termId?: string },
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const format = text(form, 'format') === 'PDF' ? 'PDF' : 'CSV';
  const client = await api();
  const result = await client.POST('/api/v1/reports/exports', { body: { scope, format, filters } });
  if (!result.data) return { error: 'The export could not be started. Try again.' };
  revalidatePath('/reports/exports');
  redirect('/reports/exports');
}

type RetentionField = 'evidenceRetentionDays' | 'recordRetentionDays';

/** UC-17 step 3 */
export async function saveRetention(
  _state: ActionState<RetentionField>,
  form: FormData,
): Promise<ActionState<RetentionField>> {
  const evidenceRetentionDays = int(form, 'evidenceRetentionDays');
  const recordRetentionDays = int(form, 'recordRetentionDays');
  const fieldErrors: ActionState<RetentionField>['fieldErrors'] = {};
  const check = (v: number | undefined) => v !== undefined && !Number.isNaN(v) && v >= 30 && v <= 3650;
  if (!check(evidenceRetentionDays)) fieldErrors.evidenceRetentionDays = 'Use 30 to 3,650 days.';
  if (!check(recordRetentionDays)) fieldErrors.recordRetentionDays = 'Use 30 to 3,650 days.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.PATCH('/api/v1/institution/settings', {
    body: { evidenceRetentionDays, recordRetentionDays },
  });
  if (!result.data) {
    return toProblem(result.error, result.response.status).code === 'RETENTION_INVALID'
      ? { fieldErrors: { recordRetentionDays: 'Records must be kept at least as long as their evidence.' } }
      : { error: 'The retention periods could not be saved.' };
  }
  revalidatePath('/reports/retention');
  return { ok: true, message: 'Saved. The next daily run uses the new periods.' };
}

'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';

export type PolicyField =
  | 'windowCount'
  | 'requiredCount'
  | 'toleranceMinutes'
  | 'windowCountMin'
  | 'windowCountMax'
  | 'toleranceMinutesMax'
  | 'minAttendanceRatio';

const MESSAGES: Record<string, string> = {
  OUT_OF_RANGE: 'This value is outside the allowed range.',
  EXCEEDS_WINDOW_COUNT: 'Cannot be more than the number of windows.',
  MIN_ABOVE_MAX: 'The minimum is above the maximum.',
  OUTSIDE_LIMITS: 'The default must stay within the limits for instructors.',
};

/** UC-16: saves a new version of the institution default (If-Match against parallel edits). */
export async function savePolicy(
  _state: ActionState<PolicyField>,
  form: FormData,
): Promise<ActionState<PolicyField>> {
  // The version the admin edited, sent as If-Match.
  const version = text(form, 'version');
  const numbers = {
    windowCount: int(form, 'windowCount'),
    requiredCount: int(form, 'requiredCount'),
    toleranceMinutes: int(form, 'toleranceMinutes'),
    windowCountMin: int(form, 'windowCountMin'),
    windowCountMax: int(form, 'windowCountMax'),
    toleranceMinutesMax: int(form, 'toleranceMinutesMax'),
    minAttendancePercent: int(form, 'minAttendanceRatio'),
  };
  const fieldErrors: ActionState<PolicyField>['fieldErrors'] = {};
  for (const [key, value] of Object.entries(numbers)) {
    if (value === undefined || Number.isNaN(value)) {
      fieldErrors[(key === 'minAttendancePercent' ? 'minAttendanceRatio' : key) as PolicyField] =
        'Enter a whole number.';
    }
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const client = await api();
  const result = await client.PUT('/api/v1/policies/default', {
    params: { header: { 'If-Match': version } },
    body: {
      windowCount: numbers.windowCount!,
      requiredCount: numbers.requiredCount!,
      toleranceMinutes: numbers.toleranceMinutes!,
      additionalEvidenceAllowed: text(form, 'additionalEvidenceAllowed') === 'on',
      minAttendanceRatio: numbers.minAttendancePercent! / 100,
      limits: {
        windowCountMin: numbers.windowCountMin!,
        windowCountMax: numbers.windowCountMax!,
        toleranceMinutesMax: numbers.toleranceMinutesMax!,
      },
    },
  });
  if (!result.data) {
    const problem = toProblem(result.error, result.response.status);
    if (problem.code === 'POLICY_VERSION_MISMATCH') {
      return { error: 'Someone else changed the policy meanwhile. Reload the page to see their version.' };
    }
    if (problem.code === 'POLICY_INVALID') {
      const violations = (problem.details?.violations ?? []) as { field: string; rule: string }[];
      for (const v of violations) {
        const field = v.field.replace('limits.', '') as PolicyField;
        fieldErrors[field] ??= MESSAGES[v.rule] ?? 'This value is not allowed.';
      }
      return { fieldErrors, error: 'Check the highlighted values.' };
    }
    return { error: 'The policy could not be saved. Try again.' };
  }
  revalidatePath('/policies');
  return {
    ok: true,
    message: `Saved as version ${result.data.version}. It applies to sessions that start from now on.`,
  };
}

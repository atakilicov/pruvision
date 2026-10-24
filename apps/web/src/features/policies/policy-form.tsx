'use client';

import type { Schema } from '@pruvision/contracts';
import { checkClass } from '@/components/ui/modal';
import { Button, Card, Field, FormError, Grid, inputClass } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';
import type { PolicyField } from './actions';

export function PolicyForm({
  policy,
  action,
}: {
  policy: Schema<'InstitutionPolicyResponse'>;
  action: (state: ActionState<PolicyField>, form: FormData) => Promise<ActionState<PolicyField>>;
}) {
  const { state, pending, onSubmit } = useFormAction(action, {});
  const e = state.fieldErrors ?? {};
  const number = (name: PolicyField, value: number, min: number, max: number) => (
    <input className={inputClass} name={name} type="number" min={min} max={max} defaultValue={value} />
  );
  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="version" value={policy.version} />
      {state.error && <FormError>{state.error}</FormError>}
      <Grid>
        <Card title="Default evaluation">
          <Field
            label="Verification windows"
            name="windowCount"
            hint="Per session, 1–12."
            error={e.windowCount}
          >
            {number('windowCount', policy.rules.windowCount, 1, 12)}
          </Field>
          <Field
            label="Required windows"
            name="requiredCount"
            hint="Windows with valid evidence for Verified."
            error={e.requiredCount}
          >
            {number('requiredCount', policy.rules.requiredCount, 1, 12)}
          </Field>
          <Field
            label="Time tolerance (min)"
            name="toleranceMinutes"
            hint="Evidence just before or after a window still counts."
            error={e.toleranceMinutes}
          >
            {number('toleranceMinutes', policy.rules.toleranceMinutes, 0, 30)}
          </Field>
        </Card>
        <Card title="Limits for instructors">
          <Field label="Fewest windows" name="windowCountMin" error={e.windowCountMin}>
            {number('windowCountMin', policy.limits.windowCountMin, 1, 12)}
          </Field>
          <Field label="Most windows" name="windowCountMax" error={e.windowCountMax}>
            {number('windowCountMax', policy.limits.windowCountMax, 1, 12)}
          </Field>
          <Field label="Tolerance up to (min)" name="toleranceMinutesMax" error={e.toleranceMinutesMax}>
            {number('toleranceMinutesMax', policy.limits.toleranceMinutesMax, 0, 30)}
          </Field>
          <label className={checkClass}>
            <input
              type="checkbox"
              name="additionalEvidenceAllowed"
              defaultChecked={policy.rules.additionalEvidenceAllowed}
            />{' '}
            Instructors may allow additional evidence (QR)
          </label>
        </Card>
        <Card title="Reporting" wide>
          <Field
            label="Attendance threshold (%)"
            name="minAttendanceRatio"
            hint="Reports highlight students below it."
            error={e.minAttendanceRatio}
          >
            {number('minAttendanceRatio', Math.round(policy.minAttendanceRatio * 100), 0, 100)}
          </Field>
        </Card>
      </Grid>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
        {state.ok && <span role="status">{state.message}</span>}
      </div>
    </form>
  );
}

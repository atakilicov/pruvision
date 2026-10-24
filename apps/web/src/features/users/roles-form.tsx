'use client';

import { checkClass, checksClass } from '@/components/ui/modal';
import { Button, FieldSet, FormError } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';

const ROLES = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'INSTRUCTOR', label: 'Instructor' },
  { value: 'INSTITUTION_ADMIN', label: 'Institution Admin' },
] as const;

export function RolesForm({
  roles,
  action,
}: {
  roles: string[];
  action: (state: ActionState<'roles'>, form: FormData) => Promise<ActionState<'roles'>>;
}) {
  const { state, pending, onSubmit } = useFormAction<ActionState<'roles'>>(action, {});
  return (
    <form onSubmit={onSubmit}>
      {state.error && <FormError>{state.error}</FormError>}
      <FieldSet legend="Roles in this institution" error={state.fieldErrors?.roles}>
        <span className={checksClass}>
          {ROLES.map((role) => (
            <label key={role.value} className={checkClass}>
              <input
                type="checkbox"
                name="roles"
                value={role.value}
                defaultChecked={roles.includes(role.value)}
              />{' '}
              {role.label}
            </label>
          ))}
        </span>
      </FieldSet>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save roles'}
        </Button>
        {state.ok && <span role="status">{state.message}</span>}
      </div>
    </form>
  );
}

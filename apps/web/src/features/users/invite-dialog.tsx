'use client';

import { useEffect } from 'react';
import { checkClass, checksClass, dialogActionsClass, Modal } from '@/components/ui/modal';
import { Button, Field, FieldSet, FormError, inputClass } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import { inviteUser, type InviteState } from './actions';

export function InviteDialog() {
  return (
    <Modal
      trigger="Invite user"
      triggerIcon="plus"
      title="Invite user"
      intro="New people get an e-mail with a link to set their password. Existing PRUVISION accounts are added to your institution."
    >
      {(close) => <InviteForm onDone={close} />}
    </Modal>
  );
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const { state, pending, onSubmit } = useFormAction<InviteState>(inviteUser, {});
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);

  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <Field label="Full name" name="fullName" error={state.fieldErrors?.fullName}>
        <input
          className={inputClass}
          name="fullName"

          autoComplete="off"
          required
        />
      </Field>
      <Field label="E-mail" name="email" error={state.fieldErrors?.email}>
        <input
          className={inputClass}
          name="email"
          type="email"

          autoComplete="off"
          required
        />
      </Field>
      <FieldSet legend="Roles" error={state.fieldErrors?.roles}>
        <span className={checksClass}>
          <label className={checkClass}>
            <input type="checkbox" name="roles" value="STUDENT" defaultChecked /> Student
          </label>
          <label className={checkClass}>
            <input type="checkbox" name="roles" value="INSTRUCTOR" /> Instructor
          </label>
          <label className={checkClass}>
            <input type="checkbox" name="roles" value="INSTITUTION_ADMIN" /> Institution Admin
          </label>
        </span>
      </FieldSet>
      <Field
        label="Member number"
        name="memberNumber"
        hint="Optional, e.g. the student number used by imports."
        error={state.fieldErrors?.memberNumber}
      >
        <input
          className={inputClass}
          name="memberNumber"

          autoComplete="off"
        />
      </Field>
      <div className={dialogActionsClass}>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Send invitation'}
        </Button>
      </div>
    </form>
  );
}

'use client';

import { dialogActionsClass, Modal } from '@/components/ui/modal';
import { Button, Field, FormError, inputClass, monoClass, Note } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';
import { createApiKey } from './actions';

/** The key is shown once, right after it is created. */
export function ApiKeyDialog() {
  return (
    <Modal
      trigger="New API key"
      triggerIcon="key"
      triggerVariant="secondary"
      title="New API key"
      intro="Your student information system sends rows to PRUVISION with this key in the X-Api-Key header."
    >
      {(close) => <KeyForm onDone={close} />}
    </Modal>
  );
}

function KeyForm({ onDone }: { onDone: () => void }) {
  const { state, pending, onSubmit } = useFormAction<ActionState>(createApiKey, {});
  if (state.ok && state.message) {
    return (
      <>
        <Note>Copy the key now. It is not shown again.</Note>
        <p className={monoClass} style={{ wordBreak: 'break-all', userSelect: 'all', marginBottom: 14 }}>
          {state.message}
        </p>
        <div className={dialogActionsClass}>
          <Button type="button" onClick={onDone}>
            Done
          </Button>
        </div>
      </>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <Field label="Used by" name="name" error={state.fieldErrors?.name}>
        <input className={inputClass} name="name" placeholder="OBS nightly sync" autoComplete="off" />
      </Field>
      <div className={dialogActionsClass}>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create key'}
        </Button>
      </div>
    </form>
  );
}

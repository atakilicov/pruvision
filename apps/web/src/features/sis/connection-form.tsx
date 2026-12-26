'use client';

import { useEffect, useRef } from 'react';
import { FormFields, type FieldSpec } from '@/components/ui/form-dialog';
import { Button, FormError } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';
import { saveConnection } from './actions';

/**
 * The connection form. Forms keep what was typed (WD-07), but the API key is
 * a secret: once it is saved it is removed from the page.
 */
export function ConnectionForm({ fields }: { fields: FieldSpec[] }) {
  const { state, pending, onSubmit } = useFormAction<ActionState>(saveConnection, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const key = form.current?.elements.namedItem('apiKey');
    if (state.ok && key instanceof HTMLInputElement) key.value = '';
  }, [state]);
  return (
    <form ref={form} onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <FormFields fields={fields} state={state} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
        {state.ok && state.message && <span role="status">{state.message}</span>}
      </div>
    </form>
  );
}

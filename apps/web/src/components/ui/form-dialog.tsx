'use client';

import { useEffect } from 'react';
import type { ActionState } from '@/lib/forms/action-state';
import type { IconName } from './icon';
import { checkClass, checksClass, dialogActionsClass, Modal } from './modal';
import { Button, Field, FieldSet, FormError, inputClass, selectClass } from './primitives';
import { useFormAction } from './use-form-action';

/** A form field described as data, so Server Components can declare forms. */
export interface FieldSpec {
  name: string;
  label: string;
  type?:
    | 'text'
    | 'email'
    | 'password'
    | 'number'
    | 'date'
    | 'time'
    | 'select'
    | 'checkboxes'
    | 'textarea'
    | 'file';
  hint?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** For checkboxes: the checked values. */
  defaultValue?: string | number | string[];
  required?: boolean;
  accept?: string;
}

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

export function FormFields({ fields, state }: { fields: FieldSpec[]; state: ActionState }) {
  return (
    <>
      {fields.map((f) => {
        const error = state.fieldErrors?.[f.name];
        if (f.type === 'checkboxes') {
          const checked = Array.isArray(f.defaultValue) ? f.defaultValue : [];
          return (
            <FieldSet key={f.name} legend={f.label} error={error}>
              <span className={checksClass}>
                {f.options?.length ? (
                  f.options.map((o) => (
                    <label key={o.value} className={checkClass}>
                      <input
                        type="checkbox"
                        name={f.name}
                        value={o.value}
                        defaultChecked={checked.includes(o.value)}
                      />{' '}
                      {o.label}
                    </label>
                  ))
                ) : (
                  <span>{f.hint ?? 'Nothing to choose from.'}</span>
                )}
              </span>
            </FieldSet>
          );
        }
        const common = {
          name: f.name,
          required: f.required,
          defaultValue: Array.isArray(f.defaultValue) ? undefined : f.defaultValue,
          placeholder: f.placeholder,
        };
        return (
          <Field key={f.name} label={f.label} name={f.name} hint={f.hint} error={error}>
            {f.type === 'select' ? (
              <select className={selectClass} {...common} defaultValue={common.defaultValue ?? ''}>
                <option value="" disabled>
                  Choose…
                </option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea className={inputClass} rows={3} {...common} />
            ) : (
              <input
                className={inputClass}
                type={f.type ?? 'text'}
                accept={f.accept}
                autoComplete="off"
                {...common}
              />
            )}
          </Field>
        );
      })}
    </>
  );
}

/** A button that opens a dialog with the form; closes when the action succeeds. */
export function FormDialog({
  trigger,
  triggerIcon,
  triggerVariant,
  title,
  intro,
  submitLabel,
  fields,
  action,
}: {
  trigger: string;
  triggerIcon?: IconName;
  triggerVariant?: 'primary' | 'secondary';
  title: string;
  intro?: string;
  submitLabel: string;
  fields: FieldSpec[];
  action: Action;
}) {
  return (
    <Modal
      trigger={trigger}
      triggerIcon={triggerIcon}
      triggerVariant={triggerVariant}
      title={title}
      intro={intro}
    >
      {(close) => <DialogBody fields={fields} action={action} submitLabel={submitLabel} onDone={close} />}
    </Modal>
  );
}

function DialogBody({
  fields,
  action,
  submitLabel,
  onDone,
}: {
  fields: FieldSpec[];
  action: Action;
  submitLabel: string;
  onDone: () => void;
}) {
  const { state, pending, onSubmit } = useFormAction<ActionState>(action, {});
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <FormFields fields={fields} state={state} />
      <div className={dialogActionsClass}>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** The same form inline on a page; it stays open and shows the result. */
export function InlineForm({
  fields,
  action,
  submitLabel,
  variant = 'primary',
}: {
  fields: FieldSpec[];
  action: Action;
  submitLabel: string;
  variant?: 'primary' | 'secondary';
}) {
  const { state, pending, onSubmit } = useFormAction<ActionState>(action, {});
  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <FormFields fields={fields} state={state} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
        {state.ok && state.message && <span role="status">{state.message}</span>}
      </div>
    </form>
  );
}

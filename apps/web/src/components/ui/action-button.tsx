'use client';

import { useEffect } from 'react';
import type { ActionState } from '@/lib/forms/action-state';
import type { IconName } from './icon';
import { dialogActionsClass, Modal } from './modal';
import { Button, FormError, inlineErrorClass } from './primitives';
import { useFormAction } from './use-form-action';

type Variant = 'primary' | 'secondary' | 'destructive';

/**
 * A button that runs a Server Action bound to its arguments on the server
 * (e.g. `deactivate.bind(null, id)`). With `confirm`, a dialog explains the
 * consequence first. Errors are shown next to the button.
 */
export function ActionButton({
  action,
  label,
  pendingLabel,
  variant = 'secondary',
  icon,
  confirm,
  title,
}: {
  action: (state: ActionState) => Promise<ActionState>;
  label: string;
  pendingLabel?: string;
  variant?: Variant;
  icon?: IconName;
  confirm?: { title: string; intro: string; confirmLabel: string };
  /** Tooltip of the inline button. */
  title?: string;
}) {
  if (confirm) {
    return (
      <Modal
        trigger={label}
        triggerIcon={icon}
        triggerVariant={variant}
        title={confirm.title}
        intro={confirm.intro}
      >
        {(close) => (
          <ConfirmForm
            action={action}
            onDone={close}
            label={confirm.confirmLabel}
            pendingLabel={pendingLabel}
            variant={variant === 'destructive' ? 'destructive' : 'primary'}
          />
        )}
      </Modal>
    );
  }
  return (
    <InlineAction
      action={action}
      label={label}
      pendingLabel={pendingLabel}
      variant={variant}
      icon={icon}
      title={title}
    />
  );
}

function InlineAction({
  action,
  label,
  pendingLabel,
  variant,
  icon,
  title,
}: {
  action: (state: ActionState) => Promise<ActionState>;
  label: string;
  pendingLabel?: string;
  variant: Variant;
  icon?: IconName;
  title?: string;
}) {
  const { state: shown, pending, onSubmit } = useFormAction<ActionState>((prev) => action(prev), {});
  return (
    <form onSubmit={onSubmit} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <Button type="submit" variant={variant} icon={icon} title={title} disabled={pending}>
        {pending ? (pendingLabel ?? label) : label}
      </Button>
      {shown.error && (
        <span className={inlineErrorClass} role="alert">
          {shown.error}
        </span>
      )}
      {shown.ok && shown.message && <span role="status">{shown.message}</span>}
    </form>
  );
}

function ConfirmForm({
  action,
  onDone,
  label,
  pendingLabel,
  variant,
}: {
  action: (state: ActionState) => Promise<ActionState>;
  onDone: () => void;
  label: string;
  pendingLabel?: string;
  variant: 'primary' | 'destructive';
}) {
  const { state, pending, onSubmit } = useFormAction<ActionState>((prev) => action(prev), {});
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit}>
      {state.error && <FormError>{state.error}</FormError>}
      <div className={dialogActionsClass}>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? (pendingLabel ?? label) : label}
        </Button>
      </div>
    </form>
  );
}

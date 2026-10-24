'use client';

import { useState } from 'react';
import { dialogActionsClass, Modal } from '@/components/ui/modal';
import { Button, Field, FormError, inputClass, monoClass, selectClass } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';

type Config = { txPowerDbm: number; advIntervalMs: number; displayMode: string; locale: 'TR' | 'EN' };

function Saved({ state }: { state: ActionState }) {
  return state.ok && state.message ? <span role="status">{state.message}</span> : null;
}

export function ConfigForm({
  config,
  action,
}: {
  config: Config;
  action: (
    state: ActionState<'txPowerDbm' | 'advIntervalMs'>,
    form: FormData,
  ) => Promise<ActionState<'txPowerDbm' | 'advIntervalMs'>>;
}) {
  const { state, pending, onSubmit } = useFormAction(action, {});
  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <Field
        label="Transmit power (dBm)"
        name="txPowerDbm"
        hint="Lower values shrink the area where phones see the device."
        error={state.fieldErrors?.txPowerDbm}
      >
        <input className={inputClass} name="txPowerDbm" type="number" defaultValue={config.txPowerDbm} />
      </Field>
      <Field label="Advertising interval (ms)" name="advIntervalMs" error={state.fieldErrors?.advIntervalMs}>
        <input
          className={inputClass}
          name="advIntervalMs"
          type="number"
          defaultValue={config.advIntervalMs}
        />
      </Field>
      <Field label="Display" name="displayMode">
        <select className={selectClass} name="displayMode" defaultValue={config.displayMode}>
          <option value="STANDARD">Standard: room, course and session state</option>
          <option value="MINIMAL">Minimal: room and state only</option>
        </select>
      </Field>
      <Field label="Display language" name="locale">
        <select className={selectClass} name="locale" defaultValue={config.locale}>
          <option value="TR">Turkish</option>
          <option value="EN">English</option>
        </select>
      </Field>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save configuration'}
        </Button>
        <Saved state={state} />
      </div>
    </form>
  );
}

export function RoomForm({
  roomId,
  rooms,
  action,
}: {
  roomId: string | null;
  rooms: { id: string; name: string }[];
  action: (state: ActionState<'roomId'>, form: FormData) => Promise<ActionState<'roomId'>>;
}) {
  const { state, pending, onSubmit } = useFormAction(action, {});
  return (
    <form onSubmit={onSubmit} noValidate>
      <Field label="Room" name="roomId" error={state.fieldErrors?.roomId}>
        <select className={selectClass} name="roomId" defaultValue={roomId ?? ''}>
          <option value="" disabled>
            Choose a room
          </option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </Field>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? 'Moving…' : 'Move device'}
        </Button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/**
 * Decommissioning cannot be undone from the panel (the device must be paired
 * again), so the admin confirms by typing the serial number.
 */
export function DecommissionDialog({
  serialNumber,
  roomName,
  action,
}: {
  serialNumber: string;
  roomName: string | null;
  action: (state: ActionState<'confirmSerial'>, form: FormData) => Promise<ActionState<'confirmSerial'>>;
}) {
  return (
    <Modal
      trigger="Decommission device"
      triggerVariant="destructive"
      title={`Decommission ${serialNumber}?`}
      intro={`The device stops broadcasting${roomName ? ` in room ${roomName}` : ''}, its certificate is revoked and its open alerts close. Attendance evidence it produced stays. To use it again, it must be set up with a new pairing code.`}
    >
      {(close) => <DecommissionForm serialNumber={serialNumber} action={action} onCancel={close} />}
    </Modal>
  );
}

function DecommissionForm({
  serialNumber,
  action,
  onCancel,
}: {
  serialNumber: string;
  action: (state: ActionState<'confirmSerial'>, form: FormData) => Promise<ActionState<'confirmSerial'>>;
  onCancel: () => void;
}) {
  const { state, pending, onSubmit } = useFormAction(action, {});
  const [typed, setTyped] = useState('');
  const matches = typed.trim().toUpperCase() === serialNumber;
  return (
    <form onSubmit={onSubmit} noValidate>
      {state.error && <FormError>{state.error}</FormError>}
      <Field
        label={`Type ${serialNumber} to confirm`}
        name="confirmSerial"
        hint="Instructors in this room can use Mobile Master meanwhile."
        error={state.fieldErrors?.confirmSerial}
      >
        <input
          className={`${inputClass} ${monoClass}`}
          name="confirmSerial"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </Field>
      <div className={dialogActionsClass}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={!matches || pending}>
          {pending ? 'Decommissioning…' : 'Decommission'}
        </Button>
      </div>
    </form>
  );
}

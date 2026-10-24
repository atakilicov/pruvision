'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';

function refresh(id: string) {
  revalidatePath('/devices');
  revalidatePath(`/devices/${id}`);
  revalidatePath('/dashboard');
}

type ConfigField = 'txPowerDbm' | 'advIntervalMs';

/** UC-15 step 3: the device applies the new version and reports it back (4a while pending). */
export async function updateConfig(
  id: string,
  _state: ActionState<ConfigField>,
  form: FormData,
): Promise<ActionState<ConfigField>> {
  const txPowerDbm = int(form, 'txPowerDbm');
  const advIntervalMs = int(form, 'advIntervalMs');
  const fieldErrors: ActionState<ConfigField>['fieldErrors'] = {};
  if (txPowerDbm === undefined || Number.isNaN(txPowerDbm) || txPowerDbm < -24 || txPowerDbm > 20)
    fieldErrors.txPowerDbm = 'Use a whole number from −24 to 20 dBm.';
  if (
    advIntervalMs === undefined ||
    Number.isNaN(advIntervalMs) ||
    advIntervalMs < 100 ||
    advIntervalMs > 10240
  )
    fieldErrors.advIntervalMs = 'Use a whole number from 100 to 10,240 ms.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const client = await api();
  const result = await client.PATCH('/api/v1/devices/{id}/config', {
    params: { path: { id } },
    body: {
      txPowerDbm,
      advIntervalMs,
      displayMode: text(form, 'displayMode') === 'MINIMAL' ? 'MINIMAL' : 'STANDARD',
      locale: text(form, 'locale') === 'EN' ? 'EN' : 'TR',
    },
  });
  if (!result.data) return { error: 'The configuration could not be saved. Try again.' };
  refresh(id);
  return { ok: true, message: 'Saved. The device applies it when it next connects.' };
}

export async function moveDevice(
  id: string,
  _state: ActionState<'roomId'>,
  form: FormData,
): Promise<ActionState<'roomId'>> {
  const roomId = text(form, 'roomId');
  if (!roomId) return { fieldErrors: { roomId: 'Choose a room.' } };
  const client = await api();
  const result = await client.PUT('/api/v1/devices/{id}/room', {
    params: { path: { id } },
    body: { roomId },
  });
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return {
      fieldErrors: {
        roomId:
          code === 'ROOM_HAS_DEVICE'
            ? 'This room already has a Physical Master.'
            : 'The device could not be moved.',
      },
    };
  }
  refresh(id);
  return { ok: true, message: 'Moved. The device receives the new room’s schedule.' };
}

/** UC-15: the device fetches its schedule, configuration and time again. */
export async function resync(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/devices/{id}/resync', { params: { path: { id } } });
  if (!result.response.ok) return { error: 'The request could not be sent.' };
  refresh(id);
  return { ok: true, message: 'Re-sync requested.' };
}

/** UC-15: restart a device that reports but misbehaves; it answers before restarting. */
export async function reboot(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/devices/{id}/reboot', { params: { path: { id } } });
  if (!result.response.ok) {
    const code = toProblem(result.error, result.response.status).code;
    return {
      error:
        code === 'DEVICE_NOT_REPORTING'
          ? 'The device is not reporting, so it cannot be restarted from here. Check its power and network.'
          : 'The restart could not be requested.',
    };
  }
  refresh(id);
  return { ok: true, message: 'Restart requested.' };
}

/** UC-14, UC-15: the display flashes white and the LED blinks for 30 s, to find the device. */
export async function identify(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/devices/{id}/identify', { params: { path: { id } } });
  if (!result.response.ok) {
    const code = toProblem(result.error, result.response.status).code;
    return {
      error:
        code === 'DEVICE_NOT_REPORTING'
          ? 'The device is not reporting, so it cannot flash its display. Check its power and network.'
          : 'The request could not be sent.',
    };
  }
  refresh(id);
  return { ok: true, message: 'Sent. Look for the flashing display.' };
}

/** Ends the flashing before its 30 s are over. */
export async function stopIdentify(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/devices/{id}/identify/stop', { params: { path: { id } } });
  if (!result.response.ok)
    return { error: 'The device could not be reached. The flashing ends by itself after 30 seconds.' };
  refresh(id);
  return { ok: true, message: 'Stopped.' };
}

/**
 * Strong confirmation: the admin types the serial number. The device stops
 * broadcasting, its certificate is revoked and it returns to Provisioning.
 */
export async function decommission(
  id: string,
  serialNumber: string,
  _state: ActionState<'confirmSerial'>,
  form: FormData,
): Promise<ActionState<'confirmSerial'>> {
  if (text(form, 'confirmSerial').toUpperCase() !== serialNumber)
    return { fieldErrors: { confirmSerial: `Type ${serialNumber} to confirm.` } };
  const client = await api();
  const result = await client.POST('/api/v1/devices/{id}/decommission', { params: { path: { id } } });
  if (!result.response.ok) return { error: 'The device could not be decommissioned.' };
  refresh(id);
  redirect('/devices');
}

export async function acknowledgeAlert(
  deviceId: string,
  alertId: string,
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/device-alerts/{id}/acknowledge', {
    params: { path: { id: alertId } },
  });
  if (!result.response.ok) return { error: 'Could not acknowledge the alert.' };
  refresh(deviceId);
  return { ok: true };
}

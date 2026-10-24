'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { normalisePairingCode, pairingCodeProblem, SERIAL_PATTERN } from './state';

export type RegisterField = 'serialNumber' | 'pairingCode' | 'roomId';

export interface RegisterState {
  /** The registered device; the wizard continues on its setup page. */
  deviceId?: string;
  fieldErrors?: Partial<Record<RegisterField, string>>;
  error?: string;
  /** DEVICE_ALREADY_REGISTERED: the registered device, so the admin can decommission it. */
  registeredDeviceId?: string;
}

/** UC-14 steps 2–3: serial number and pairing code as shown on the device, and its room. */
export async function registerDevice(_state: RegisterState, form: FormData): Promise<RegisterState> {
  const serialNumber = String(form.get('serialNumber') ?? '')
    .trim()
    .toUpperCase();
  const pairingCode = normalisePairingCode(String(form.get('pairingCode') ?? ''));
  const roomId = String(form.get('roomId') ?? '');

  const fieldErrors: RegisterState['fieldErrors'] = {};
  if (!serialNumber) fieldErrors.serialNumber = 'Enter the serial number shown on the device.';
  else if (!SERIAL_PATTERN.test(serialNumber))
    fieldErrors.serialNumber = 'Use the serial number exactly as shown, e.g. PM-S3-4B1FC4.';
  const codeProblem = pairingCodeProblem(pairingCode);
  if (codeProblem) fieldErrors.pairingCode = codeProblem;
  if (!roomId) fieldErrors.roomId = 'Choose the room the device is mounted in.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const client = await api();
  const result = await client.POST('/api/v1/devices/claims', { body: { serialNumber, pairingCode, roomId } });
  if (!result.data) {
    const problem = toProblem(result.error, result.response.status);
    switch (problem.code) {
      case 'PAIRING_CODE_INVALID':
        return {
          fieldErrors: {
            pairingCode:
              'Serial number and code do not match a device waiting for registration. Check both; a code expires after 15 minutes and the display then shows a new one.',
          },
        };
      case 'ROOM_HAS_DEVICE':
        return {
          fieldErrors: {
            roomId:
              'This room got a Physical Master meanwhile. Choose another room or move that device first.',
          },
        };
      case 'DEVICE_ALREADY_REGISTERED': {
        const devices = await client.GET('/api/v1/devices');
        const registered = devices.data?.find((d) => d.serialNumber === serialNumber);
        return {
          fieldErrors: {
            serialNumber:
              'This device is still registered. Decommission it on its page first; it then shows a new pairing code.',
          },
          registeredDeviceId: registered?.id,
        };
      }
      case 'VALIDATION_FAILED':
        return {
          fieldErrors: { serialNumber: 'Use the serial number exactly as shown, e.g. PM-S3-4B1FC4.' },
        };
      case 'DEVICE_CA_NOT_CONFIGURED':
        return {
          error:
            'Device registration is not set up on the server yet: the device certificate authority is missing.',
        };
      default:
        return { error: 'The device could not be registered. Try again.' };
    }
  }
  revalidatePath('/devices');
  revalidatePath('/dashboard');
  return { deviceId: result.data.id };
}

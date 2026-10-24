'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';
import { ACCESS_COOKIE, apiBaseUrl } from '@/lib/session/tokens';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** UC-19 steps 2–3 */
export async function createInstitution(_state: ActionState, form: FormData): Promise<ActionState> {
  const name = text(form, 'name');
  const slug = text(form, 'slug');
  const email = text(form, 'email');
  const fullName = text(form, 'fullName');
  const fieldErrors: Record<string, string> = {};
  if (name.length < 2) fieldErrors.name = 'Enter the institution’s name.';
  if (slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    fieldErrors.slug = 'Use lower-case letters, digits and dashes.';
  if (!EMAIL.test(email)) fieldErrors.email = 'Enter the first admin’s e-mail.';
  if (!fullName) fieldErrors.fullName = 'Enter the first admin’s name.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/platform/institutions', {
    body: { name, ...(slug && { slug }), firstAdmin: { email, fullName } },
  });
  if (!result.data) {
    return toProblem(result.error, result.response.status).code === 'INSTITUTION_SLUG_TAKEN'
      ? { fieldErrors: { slug: 'Another institution uses this short name. Choose another.' } }
      : { error: 'The institution could not be created.' };
  }
  revalidatePath('/platform/institutions');
  redirect(`/platform/institutions/${result.data.id}`);
}

export async function renameInstitution(
  id: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const name = text(form, 'name');
  if (name.length < 2) return { fieldErrors: { name: 'Enter the name.' } };
  const client = await api();
  const result = await client.PATCH('/api/v1/platform/institutions/{id}', {
    params: { path: { id } },
    body: { name },
  });
  if (!result.data) return { error: 'The name could not be saved.' };
  revalidatePath('/platform/institutions', 'layout');
  return { ok: true, message: 'Saved.' };
}

export async function setInstitutionStatus(
  id: string,
  status: 'SUSPENDED' | 'ACTIVE',
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const path = { params: { path: { id } } };
  const result =
    status === 'SUSPENDED'
      ? await client.POST('/api/v1/platform/institutions/{id}/suspend', path)
      : await client.POST('/api/v1/platform/institutions/{id}/reactivate', path);
  if (!result.data) return { error: 'The status could not be changed.' };
  revalidatePath('/platform/institutions', 'layout');
  return { ok: true };
}

export async function appointInstitutionAdmin(
  id: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const email = text(form, 'email');
  const fullName = text(form, 'fullName');
  const fieldErrors: Record<string, string> = {};
  if (!EMAIL.test(email)) fieldErrors.email = 'Enter an e-mail address.';
  if (!fullName) fieldErrors.fullName = 'Enter the name.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/platform/institutions/{id}/admins', {
    params: { path: { id } },
    body: { email, fullName },
  });
  if (!result.response.ok) return { error: 'The admin could not be invited.' };
  revalidatePath(`/platform/institutions/${id}`);
  return { ok: true };
}

/** UC-19 step 4 */
export async function appointStaff(_state: ActionState, form: FormData): Promise<ActionState> {
  const email = text(form, 'email');
  const fullName = text(form, 'fullName');
  const role = text(form, 'role') === 'SUPERADMIN' ? 'SUPERADMIN' : 'SYSTEM_ADMIN';
  const fieldErrors: Record<string, string> = {};
  if (!EMAIL.test(email)) fieldErrors.email = 'Enter an e-mail address.';
  if (!fullName) fieldErrors.fullName = 'Enter the name.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/platform/admins', { body: { email, fullName, role } });
  if (!result.data) {
    return toProblem(result.error, result.response.status).code === 'ALREADY_PLATFORM_STAFF'
      ? { fieldErrors: { email: 'This person already has the role.' } }
      : { error: 'The person could not be added.' };
  }
  revalidatePath('/platform/admins');
  return { ok: true };
}

export async function revokeStaff(
  userId: string,
  role: 'SYSTEM_ADMIN' | 'SUPERADMIN',
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const result = await client.DELETE('/api/v1/platform/admins/{userId}/roles/{role}', {
    params: { path: { userId, role } },
  });
  if (!result.response.ok) {
    return toProblem(result.error, result.response.status).code === 'LAST_SUPERADMIN'
      ? { error: 'The platform needs at least one Superadmin.' }
      : { error: 'The role could not be removed.' };
  }
  revalidatePath('/platform/admins');
  return { ok: true };
}

export async function saveSettings(_state: ActionState, form: FormData): Promise<ActionState> {
  const firmwareLinkMinutes = int(form, 'firmwareLinkMinutes');
  if (
    firmwareLinkMinutes === undefined ||
    Number.isNaN(firmwareLinkMinutes) ||
    firmwareLinkMinutes < 5 ||
    firmwareLinkMinutes > 1440
  ) {
    return { fieldErrors: { firmwareLinkMinutes: 'Use 5 to 1,440 minutes.' } };
  }
  const minMobileAppVersion = text(form, 'minMobileAppVersion');
  if (minMobileAppVersion && !/^\d+\.\d+\.\d+$/.test(minMobileAppVersion)) {
    return { fieldErrors: { minMobileAppVersion: 'Use a version like 1.4.0.' } };
  }
  const client = await api();
  const result = await client.PATCH('/api/v1/platform/settings', {
    body: {
      supportEmail: text(form, 'supportEmail') || null,
      maintenanceNotice: text(form, 'maintenanceNotice') || null,
      minMobileAppVersion: minMobileAppVersion || null,
      firmwareLinkMinutes,
    },
  });
  if (!result.data) return { error: 'The settings could not be saved. Check the e-mail address.' };
  revalidatePath('/platform/settings');
  return { ok: true, message: 'Saved.' };
}

/** UC-18 step 3: the SHA-256 is checked against the image on the server. */
export async function uploadRelease(_state: ActionState, form: FormData): Promise<ActionState> {
  const version = text(form, 'version');
  const sha256 = text(form, 'sha256').toLowerCase();
  const signature = text(form, 'signature');
  const image = form.get('image');
  const fieldErrors: Record<string, string> = {};
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version))
    fieldErrors.version = 'Use a version like 1.2.0 or 1.2.1-rc1.';
  if (!/^[0-9a-f]{64}$/.test(sha256)) fieldErrors.sha256 = 'Paste the 64-character SHA-256 of the image.';
  if (!signature) fieldErrors.signature = 'Paste the base64 signature.';
  if (!(image instanceof File) || image.size === 0) fieldErrors.image = 'Choose the .bin image.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const body = new FormData();
  body.set('version', version);
  body.set('sha256', sha256);
  body.set('signature', signature);
  const notes = text(form, 'notes');
  if (notes) body.set('notes', notes);
  body.set('image', image as File, (image as File).name);
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) redirect('/sign-in');
  const response = await fetch(`${apiBaseUrl()}/api/v1/platform/firmware-releases`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  if (!response.ok) {
    const code = toProblem(await response.json().catch(() => null), response.status).code;
    switch (code) {
      case 'FIRMWARE_HASH_MISMATCH':
        return { fieldErrors: { sha256: 'This is not the SHA-256 of the chosen image.' } };
      case 'FIRMWARE_VERSION_EXISTS':
        return { fieldErrors: { version: 'A release with this version exists.' } };
      case 'VALIDATION_FAILED':
        return { fieldErrors: { signature: 'The signature must be base64.' } };
      default:
        return { error: 'The release could not be uploaded.' };
    }
  }
  revalidatePath('/platform/firmware');
  return { ok: true };
}

/** UC-18 step 3: offer the release to a pilot group. */
export async function startRollout(_state: ActionState, form: FormData): Promise<ActionState> {
  const releaseId = text(form, 'releaseId');
  const deviceIds = form.getAll('deviceIds').map(String);
  const fieldErrors: Record<string, string> = {};
  if (!releaseId) fieldErrors.releaseId = 'Choose the release.';
  if (deviceIds.length === 0) fieldErrors.deviceIds = 'Choose the devices of the pilot group.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/platform/firmware-rollouts', { body: { releaseId, deviceIds } });
  if (!result.data) return { error: 'The roll-out could not be started.' };
  revalidatePath('/platform/firmware');
  redirect(`/platform/firmware/rollouts/${result.data.id}`);
}

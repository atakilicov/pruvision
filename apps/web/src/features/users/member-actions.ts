'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';
import type { ActionState } from '@/lib/forms/action-state';

const ROLES = ['STUDENT', 'INSTRUCTOR', 'INSTITUTION_ADMIN'] as const;
type Role = (typeof ROLES)[number];

function refresh(userId: string) {
  revalidatePath('/users');
  revalidatePath(`/users/${userId}`);
}

function lastAdmin(code: string): string | undefined {
  return code === 'LAST_ADMIN'
    ? 'The institution needs at least one active Institution Admin. Make someone else an admin first.'
    : undefined;
}

/** UC-11: replace the person's roles. */
export async function setRoles(userId: string, _state: ActionState<'roles'>, form: FormData) {
  const roles = form.getAll('roles').filter((r): r is Role => ROLES.includes(r as Role));
  if (roles.length === 0) return { fieldErrors: { roles: 'Choose at least one role.' } };
  const client = await api();
  const result = await client.PUT('/api/v1/users/{userId}/roles', {
    params: { path: { userId } },
    body: { roles },
  });
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return { error: lastAdmin(code) ?? 'The roles could not be saved. Try again.' };
  }
  refresh(userId);
  return { ok: true, message: 'Roles saved.' };
}

/** UC-11: the person can no longer sign in to this institution; records are kept. */
export async function deactivate(userId: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/users/{userId}/deactivate', { params: { path: { userId } } });
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return { error: lastAdmin(code) ?? 'The membership could not be deactivated.' };
  }
  refresh(userId);
  return { ok: true };
}

export async function activate(userId: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/users/{userId}/activate', { params: { path: { userId } } });
  if (!result.data) {
    const code = toProblem(result.error, result.response.status).code;
    return {
      error:
        code === 'INVITATION_PENDING'
          ? 'The person has not accepted the invitation yet.'
          : 'The membership could not be activated.',
    };
  }
  refresh(userId);
  return { ok: true };
}

/** Sends a new invitation link, e.g. to a person the SIS synchronisation added without an e-mail. */
export async function sendInvitation(userId: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/users/{userId}/invitation', { params: { path: { userId } } });
  if (!result.response.ok) return { error: 'The invitation could not be sent.' };
  return { ok: true, message: 'Invitation sent.' };
}

/** NFR-S2: the student can bind a new phone at the next sign-in. */
export async function resetPhone(userId: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.DELETE('/api/v1/users/{userId}/device-binding', {
    params: { path: { userId } },
  });
  if (!result.response.ok) return { error: 'The phone binding could not be reset.' };
  refresh(userId);
  return { ok: true };
}

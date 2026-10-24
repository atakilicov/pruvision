'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import type { ActionState } from '@/lib/forms/action-state';

export async function markAllRead(_state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/me/notifications/read-all');
  if (!result.response.ok) return { error: 'Could not mark the notifications as read.' };
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function markRead(id: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/me/notifications/{id}/read', { params: { path: { id } } });
  if (!result.response.ok) return { error: 'Could not mark it as read.' };
  revalidatePath('/', 'layout');
  return { ok: true };
}

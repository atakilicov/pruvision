import 'server-only';
import { api, unwrap } from '@/lib/api/client';

export async function unreadCount(): Promise<number> {
  const client = await api();
  const result = await client.GET('/api/v1/me/notifications/unread-count');
  // The count is decoration in the sidebar; a failure must not break the page.
  return result.data?.unread ?? 0;
}

export async function listNotifications(cursor?: string) {
  const client = await api();
  return unwrap(
    await client.GET('/api/v1/me/notifications', {
      params: { query: { limit: 30, ...(cursor && { cursor }) } },
    }),
  );
}

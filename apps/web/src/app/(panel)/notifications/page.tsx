import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/ui/action-button';
import { Badge, EmptyState, Muted, PageHeader, Table } from '@/components/ui/primitives';
import { markAllRead, markRead } from '@/features/notifications/actions';
import { listNotifications } from '@/features/notifications/queries';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Notifications' };

/** Where a notification leads in the panel. */
function target(refs: Record<string, string>): string | null {
  if (refs.deviceId) return `/devices/${refs.deviceId}`;
  if (refs.courseId) return `/courses/${refs.courseId}`;
  return null;
}

/** In-app notifications of the admin, e.g. device alerts (UC-15). */
export default async function NotificationsPage({ searchParams }: PageProps<'/notifications'>) {
  const { cursor } = await searchParams;
  const page = await listNotifications(typeof cursor === 'string' ? cursor : undefined);
  const now = new Date();
  const unread = page.items.some((n) => !n.readAt);
  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Device alerts and other events that need you."
        actions={unread ? <ActionButton action={markAllRead} label="Mark all as read" /> : undefined}
      />
      {page.items.length === 0 ? (
        <EmptyState title="Nothing new">You will be told here when a device needs attention.</EmptyState>
      ) : (
        <Table head={['', 'Notification', 'When', '']}>
          {page.items.map((n) => {
            const href = target(n.refs);
            return (
              <tr key={n.id}>
                <td>{!n.readAt && <Badge tone="blue">New</Badge>}</td>
                <td>
                  <b>{href ? <Link href={href}>{n.title}</Link> : n.title}</b>
                  <br />
                  <Muted>{n.body}</Muted>
                </td>
                <td>
                  <Muted>{formatSince(n.createdAt, now)}</Muted>
                </td>
                <td>{!n.readAt && <ActionButton action={markRead.bind(null, n.id)} label="Mark read" />}</td>
              </tr>
            );
          })}
        </Table>
      )}
      {page.nextCursor && (
        <p style={{ marginTop: 14 }}>
          <Link href={`/notifications?cursor=${page.nextCursor}`}>Older notifications</Link>
        </p>
      )}
    </>
  );
}

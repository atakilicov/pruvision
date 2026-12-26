// S07: in-app notifications. Only meaningful events produce one: a verified
// record, a review decision or a change to a session.

import { useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { EmptyState, Group, QueryView, Row, Screen, TileIcon, useColors, type IconName, type Tone } from '@/components/ui';
import { api, call } from '@/lib/api/client';
import { keys, useNotifications, type Notification } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { shortDay, time } from '@/lib/format';

const LOOK: Record<Notification['type'], { icon: IconName; tone: Tone }> = {
  RECORD_VERIFIED: { icon: 'checkmark', tone: 'green' },
  REVIEW_DECIDED: { icon: 'person', tone: 'blue' },
  REVIEW_REQUIRED: { icon: 'document-text', tone: 'orange' },
  SESSION_CANCELLED: { icon: 'close', tone: 'red' },
  SESSION_MOVED: { icon: 'calendar', tone: 'orange' },
  DEVICE_ALERT: { icon: 'warning', tone: 'orange' },
  INVITATION: { icon: 'mail', tone: 'indigo' },
};

const ON_FOCUS = [keys.notifications] as const;

export default function Alerts() {
  const c = useColors();
  useRefreshOnFocus(ON_FOCUS);
  const qc = useQueryClient();
  const list = useNotifications();
  const unread = list.data?.items.some((n) => !n.readAt) ?? false;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.notifications });
  };

  const open = async (n: Notification) => {
    if (!n.readAt) {
      void call(api.POST('/api/v1/me/notifications/{id}/read', { params: { path: { id: n.id } } })).then(refresh);
    }
    // Opened inside this tab: a screen pushed into another tab that was never
    // opened would be that tab's only screen, with no way back to its list.
    const refs = n.refs as Record<string, string | undefined>;
    if (refs.recordId) {
      router.push(`/alerts/record/${refs.recordId}`);
    } else if (n.type === 'RECORD_VERIFIED' && refs.courseId && refs.sessionId) {
      // The notification names the session; its record is found through the course.
      const page = await call(
        api.GET('/api/v1/me/attendance/records', { params: { query: { courseId: refs.courseId, limit: 100 } } }),
      ).catch(() => null);
      const record = page?.items.find((r) => r.sessionId === refs.sessionId);
      router.push(record ? `/alerts/record/${record.recordId}` : '/attendance');
    } else if (refs.sessionId) {
      router.push(`/alerts/session/${refs.sessionId}`);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            unread ? (
              <Pressable
                onPress={() => void call(api.POST('/api/v1/me/notifications/read-all')).then(refresh)}
                accessibilityRole="button"
              >
                <Text style={{ color: c.blue, fontSize: 17 }}>Read all</Text>
              </Pressable>
            ) : null,
        }}
      />
      <Screen title="Alerts" refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
        <QueryView query={list}>
          {(page) =>
            page.items.length === 0 ? (
              <EmptyState icon="notifications-off-outline" title="No alerts" message="Verified records, review decisions and session changes appear here." />
            ) : (
              <Group header="Recent">
                {page.items.map((n) => (
                  <Row
                    key={n.id}
                    title={n.title}
                    subtitle={`${n.body} · ${shortDay(n.createdAt)} ${time(n.createdAt)}`}
                    lead={<TileIcon name={LOOK[n.type].icon} tone={LOOK[n.type].tone} />}
                    right={!n.readAt ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.blue }} /> : undefined}
                    onPress={() => void open(n)}
                    accessibilityLabel={`${n.readAt ? '' : 'Unread. '}${n.title}. ${n.body}`}
                  />
                ))}
              </Group>
            )
          }
        </QueryView>
      </Screen>
    </>
  );
}

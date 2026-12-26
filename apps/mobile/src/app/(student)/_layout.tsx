import { useQueryClient } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useRef } from 'react';

import { IslandTabBar, tabIcon } from '@/components/navigation/tabs';
import { keys, useMe, useUnreadCount } from '@/lib/api/queries';
import { useSessionEnd } from '@/lib/api/refresh';
import { useSession } from '@/lib/auth/hooks';
import { collector } from '@/lib/evidence/collector';

export default function StudentLayout() {
  const qc = useQueryClient();
  const unread = useUnreadCount(true);
  const me = useMe();
  const userId = useSession().userId ?? me.data?.userId;

  // Evidence capture runs while the app is in student mode, also offline.
  useEffect(() => {
    if (!userId) return;
    void collector.acquire('ui', userId, () => {
      void qc.invalidateQueries({ queryKey: keys.myAttendance });
    });
    return () => {
      void collector.release('ui');
    };
  }, [userId, qc]);

  // The record is evaluated when its session ends, a moment later (outbox):
  // read the attendance again then, and once more for a slow evaluation.
  useSessionEnd(() => {
    void qc.invalidateQueries({ queryKey: keys.myAttendance });
    setTimeout(() => void qc.invalidateQueries({ queryKey: keys.myAttendance }), 5000);
  });

  // A new alert is a record verified or decided, or a session changed: the
  // list behind the badge and the attendance figures follow it.
  const count = unread.data?.unread;
  const counted = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (count === undefined) return;
    if (counted.current !== undefined && count > counted.current) {
      void qc.invalidateQueries({ queryKey: keys.notifications, exact: true });
      void qc.invalidateQueries({ queryKey: keys.myAttendance });
      void qc.invalidateQueries({ queryKey: ['schedule'] });
    }
    counted.current = count;
  }, [count, qc]);

  return (
    <Tabs
      tabBar={(props) => <IslandTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen
        name="today"
        options={{ title: 'Today', tabBarIcon: tabIcon('today') }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: 'Schedule',
          tabBarIcon: tabIcon('calendar'),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: 'Attendance',
          tabBarIcon: tabIcon('checkmark-circle'),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarBadge: unread.data?.unread ? unread.data.unread : undefined,
          tabBarIcon: tabIcon('notifications'),
        }}
      />
    </Tabs>
  );
}

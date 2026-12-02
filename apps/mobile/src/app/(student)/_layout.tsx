import { useQueryClient } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';

import { IslandTabBar, tabIcon } from '@/components/navigation/tabs';
import { keys, useMe, useUnreadCount } from '@/lib/api/queries';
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

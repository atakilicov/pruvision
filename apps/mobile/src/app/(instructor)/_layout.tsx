import { Tabs } from 'expo-router/js-tabs';

import { IslandTabBar, tabIcon } from '@/components/navigation/tabs';
import { useReviewQueue } from '@/lib/api/queries';

export default function InstructorLayout() {
  const queue = useReviewQueue();
  const open = queue.data?.items.length ?? 0;

  return (
    <Tabs
      tabBar={(props) => <IslandTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="sessions" options={{ title: 'Sessions', tabBarIcon: tabIcon('list') }} />
      <Tabs.Screen
        name="review"
        options={{
          title: 'Review',
          tabBarIcon: tabIcon('file-tray-full'),
          tabBarBadge: open > 0 ? (open >= 100 ? '99+' : open) : undefined,
        }}
      />
      <Tabs.Screen name="policy" options={{ title: 'Policy', tabBarIcon: tabIcon('options') }} />
      <Tabs.Screen name="reports" options={{ title: 'Reports', tabBarIcon: tabIcon('bar-chart') }} />
    </Tabs>
  );
}

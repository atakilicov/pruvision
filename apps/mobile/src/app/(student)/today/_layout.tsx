import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function TodayStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Today' }} />
      <Stack.Screen name="session/[id]" options={{ ...detailOptions, title: '' }} />
    </Stack>
  );
}

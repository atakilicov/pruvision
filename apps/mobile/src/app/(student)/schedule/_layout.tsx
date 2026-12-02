import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function ScheduleStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Schedule' }} />
      <Stack.Screen name="session/[id]" options={{ ...detailOptions, title: '' }} />
    </Stack>
  );
}

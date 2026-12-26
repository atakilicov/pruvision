import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function AlertsStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Alerts' }} />
      <Stack.Screen name="record/[id]" options={{ ...detailOptions, title: 'Record' }} />
      <Stack.Screen name="session/[id]" options={{ ...detailOptions, title: '' }} />
    </Stack>
  );
}

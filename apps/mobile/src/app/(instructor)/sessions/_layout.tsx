import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function SessionsStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Sessions' }} />
      <Stack.Screen name="[id]" options={{ ...detailOptions, title: '' }} />
      <Stack.Screen name="summary/[id]" options={{ ...detailOptions, title: 'Summary' }} />
      <Stack.Screen name="students/[id]" options={{ ...detailOptions, title: '' }} />
      <Stack.Screen name="record/[recordId]" options={{ ...detailOptions, title: '' }} />
    </Stack>
  );
}

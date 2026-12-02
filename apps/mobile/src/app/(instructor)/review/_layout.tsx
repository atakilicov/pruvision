import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function ReviewStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Review' }} />
      <Stack.Screen name="[recordId]" options={{ ...detailOptions, title: '' }} />
    </Stack>
  );
}

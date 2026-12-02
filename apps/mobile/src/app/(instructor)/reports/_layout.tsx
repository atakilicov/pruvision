import { Stack } from 'expo-router';

import { useTabStackOptions } from '@/components/navigation/stack';

export default function ReportsStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Reports' }} />
    </Stack>
  );
}

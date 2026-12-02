import { Stack } from 'expo-router';

import { detailOptions, useTabStackOptions } from '@/components/navigation/stack';

export default function AttendanceStack() {
  return (
    <Stack screenOptions={useTabStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Attendance' }} />
      <Stack.Screen name="course/[id]" options={{ ...detailOptions, title: '' }} />
      <Stack.Screen name="session/[id]" options={{ ...detailOptions, title: '' }} />
      <Stack.Screen name="record/[id]" options={{ ...detailOptions, title: 'Record' }} />
    </Stack>
  );
}

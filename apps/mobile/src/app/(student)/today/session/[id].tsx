import { useLocalSearchParams } from 'expo-router';

import { StudentSessionScreen } from '@/features/student/StudentSessionScreen';

export default function TodaySession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudentSessionScreen id={id} />;
}

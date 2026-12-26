import { useLocalSearchParams } from 'expo-router';

import { StudentRecordScreen } from '@/features/student/StudentRecordScreen';

export default function AttendanceRecord() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudentRecordScreen id={id} />;
}

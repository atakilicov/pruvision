import { useLocalSearchParams } from 'expo-router';

import { QueryView } from '@/components/ui';
import { SessionSummary } from '@/features/instructor/SessionSummary';
import { useSession } from '@/lib/api/queries';

export default function Summary() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession(id);
  return <QueryView query={session}>{(s) => <SessionSummary session={s} />}</QueryView>;
}

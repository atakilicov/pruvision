// I09: the class list of one session (features/instructor/Roster).

import { useLocalSearchParams } from 'expo-router';

import { QueryView } from '@/components/ui';
import { Roster } from '@/features/instructor/Roster';
import { useSession } from '@/lib/api/queries';

export default function Students() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession(id, 15_000);
  return <QueryView query={session}>{(s) => <Roster session={s} />}</QueryView>;
}

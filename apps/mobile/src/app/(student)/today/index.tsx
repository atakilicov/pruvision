// S01: the student's day (UC-02, UC-03): the class now or next and today's
// classes with whether attendance was taken. Everything else is one tap away.

import { router, Stack } from 'expo-router';
import { useMemo } from 'react';

import { Avatar, EmptyState, Group, QueryView, Screen } from '@/components/ui';
import { BackgroundSetup } from '@/features/student/BackgroundSetup';
import { BluetoothHint } from '@/features/student/BluetoothHint';
import { ClassRow } from '@/features/student/ClassRow';
import { useNow } from '@/features/student/progress';
import { UpNext } from '@/features/student/UpNext';
import { keys, useMe, useMyRecords, useMySchedule, type ClassSession } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { collector } from '@/lib/evidence/collector';
import { addDays, longDay, sameDay, startOfDay } from '@/lib/format';

const ON_FOCUS = [['schedule'], keys.myRecords()] as const;

export default function Today() {
  const me = useMe();
  useRefreshOnFocus(ON_FOCUS);
  const from = useMemo(() => startOfDay(new Date()), []);
  // Today and the coming week, for the next class when today is over.
  const schedule = useMySchedule(from, addDays(from, 8), 30_000);
  const records = useMyRecords();
  const now = useNow(15_000);
  const bySession = useMemo(() => new Map(records.data?.items.map((r) => [r.sessionId, r]) ?? []), [records.data]);
  const open = (s: ClassSession) => router.push(`/today/session/${s.id}`);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            me.data ? <Avatar name={me.data.fullName} onPress={() => router.push('/settings')} /> : null,
        }}
      />
      <Screen
        title="Today"
        subtitle={longDay(new Date(now))}
        refreshing={schedule.isRefetching}
        onRefresh={() => {
          collector.refresh();
          void schedule.refetch();
          void records.refetch();
        }}
      >
        <QueryView query={schedule}>
          {(sessions) => {
            const today = sessions
              .filter((s) => sameDay(s.startsAt, new Date(now)))
              .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
            const live = sessions.find((s) => s.state === 'ACTIVE' || s.state === 'PAUSED');
            const next = sessions
              .filter((s) => s.state === 'SCHEDULED' && Date.parse(s.startsAt) > now)
              .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
            return (
              <>
                <UpNext live={live} next={next} now={now} onOpen={open} />
                <BluetoothHint quiet />
                <BackgroundSetup onlyWhenIncomplete />
                {today.length > 0 ? (
                  <Group>
                    {today.map((s) => (
                      <ClassRow key={s.id} session={s} record={bySession.get(s.id)} onPress={() => open(s)} />
                    ))}
                  </Group>
                ) : (
                  <EmptyState icon="sunny-outline" title="No classes today" />
                )}
              </>
            );
          }}
        </QueryView>
      </Screen>
    </>
  );
}

// I01: today's sessions with live counts, and the coming week so a room
// change or a cancellation can be done ahead (UC-07).

import { router, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  Group,
  LivePill,
  QueryView,
  Row,
  Screen,
  TileIcon,
  useColors,
} from '@/components/ui';
import { courseLine, MASTER } from '@/features/attendance/labels';
import { canBroadcast } from '@/features/instructor/rules';
import { useToday } from '@/features/instructor/today';
import { useNow } from '@/features/student/progress';
import { useLive, useMe, useReviewQueue, useSessions, type ClassSession } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { addDays, longDay, shortDay, startOfDay, time, timeRange } from '@/lib/format';

// Shown again (tab chosen, a detail closed): what is stale is read again.
const ON_FOCUS = [['sessions'], ['session'], ['review-queue']] as const;

export default function Sessions() {
  useRefreshOnFocus(ON_FOCUS);
  const me = useMe();
  // Rolls over at midnight: the tab stays mounted for days.
  const from = useToday();
  const sessions = useSessions(from, addDays(from, 1), 30_000);
  const upcoming = useSessions(addDays(from, 1), addDays(from, 8));
  const queue = useReviewQueue();

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            me.data ? <Avatar name={me.data.fullName} tone="indigo" onPress={() => router.push('/settings')} /> : null,
        }}
      />
      <Screen
        title="Sessions"
        subtitle={longDay(from)}
        refreshing={sessions.isRefetching}
        onRefresh={() => {
          void sessions.refetch();
          void upcoming.refetch();
          void queue.refetch();
        }}
      >
        <QueryView query={sessions}>
          {(list) => {
            const sorted = [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
            const live = sorted.filter((s) => s.state === 'ACTIVE' || s.state === 'PAUSED');
            const rest = sorted.filter((s) => !live.includes(s));
            if (list.length === 0) {
              return <EmptyState icon="cafe-outline" title="No sessions today" message="Sessions of your courses appear here on the day they take place." />;
            }
            return (
              <>
                {live.map((s) => (
                  <LiveSessionCard key={s.id} session={s} broadcaster={canBroadcast(s, me.data?.userId)} />
                ))}
                {rest.length > 0 ? (
                  <Group header={live.length > 0 ? 'Later today' : 'Today'}>
                    {rest.map((s) => (
                      <Row
                        key={s.id}
                        title={s.courseCode}
                        subtitle={`${s.courseTitle} · ${time(s.startsAt)} · ${s.roomName}`}
                        lead={<TileIcon name={MASTER[s.masterType].icon} tone={MASTER[s.masterType].tone} />}
                        right={<StateBadge session={s} />}
                        onPress={() => router.push(s.state === 'ENDED' ? `/sessions/summary/${s.id}` : `/sessions/${s.id}`)}
                      />
                    ))}
                  </Group>
                ) : null}
              </>
            );
          }}
        </QueryView>

        {upcoming.data ? <Upcoming list={upcoming.data} /> : null}

        {queue.data && queue.data.items.length > 0 ? (
          <Group>
            <Row
              title={`${queue.data.items.length >= 100 ? '100+' : queue.data.items.length} ${queue.data.items.length === 1 ? 'record needs' : 'records need'} review`}
              subtitle={[...new Set(queue.data.items.map((r) => `${r.courseCode ?? ''} · ${r.sessionStartsAt ? shortDay(r.sessionStartsAt) : ''}`))]
                .slice(0, 2)
                .join(', ')}
              lead={<TileIcon name="document-text" tone="orange" />}
              onPress={() => router.push('/review')}
            />
          </Group>
        ) : null}
      </Screen>
    </>
  );
}

/** The next seven days, one group per day. */
function Upcoming({ list }: { list: ClassSession[] }) {
  const days = new Map<string, ClassSession[]>();
  for (const s of [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const key = startOfDay(new Date(s.startsAt)).toISOString();
    days.set(key, [...(days.get(key) ?? []), s]);
  }
  if (days.size === 0) return null;
  return (
    <>
      {[...days.entries()].map(([key, sessions], i) => (
        <Group key={key} header={`${i === 0 ? 'Coming up · ' : ''}${longDay(key)}`}>
          {sessions.map((s) => (
            <Row
              key={s.id}
              title={s.courseCode}
              subtitle={`${s.courseTitle} · ${time(s.startsAt)} · ${s.roomName}`}
              lead={<TileIcon name={MASTER[s.masterType].icon} tone={MASTER[s.masterType].tone} />}
              right={<StateBadge session={s} />}
              onPress={() => router.push(`/sessions/${s.id}`)}
            />
          ))}
        </Group>
      ))}
    </>
  );
}

function StateBadge({ session }: { session: ClassSession }) {
  if (session.state === 'CANCELLED') return <Badge label="Cancelled" tone="red" />;
  if (session.state === 'ENDED') return <Badge label="Ended" />;
  if (session.masterType === 'MOBILE') return <Badge label="Mobile" tone="indigo" />;
  return null;
}

/** Whoever may broadcast goes straight to the broadcaster; others open the session control. */
function LiveSessionCard({ session, broadcaster }: { session: ClassSession; broadcaster: boolean }) {
  const c = useColors();
  const live = useLive(session.id, true);
  const now = useNow(5000);
  const current =
    session.windows.find((w) => Date.parse(w.startsAt) <= now && now < Date.parse(w.endsAt)) ??
    [...session.windows].reverse().find((w) => Date.parse(w.startsAt) <= now);
  const recorded = live.data?.windows.find((w) => w.index === current?.index)?.studentsWithEvidence;
  return (
    <Card
      onPress={() =>
        router.push(broadcaster ? `/broadcast/${session.id}` : `/sessions/${session.id}`)
      }
      label={`${courseLine(session)}, live`}
    >
      <View style={styles.top}>
        {session.state === 'PAUSED' ? <Badge label="Paused" tone="orange" /> : <LivePill />}
        <Text style={{ color: c.secondary, fontSize: 13 }}>{timeRange(session.startsAt, session.endsAt)}</Text>
      </View>
      <Text style={[styles.title, { color: c.label }]}>{courseLine(session)}</Text>
      <Text style={{ color: c.secondary, fontSize: 13 }}>
        Room {session.roomName} · {MASTER[session.masterType].label}
      </Text>
      <View style={styles.kpis}>
        <Kpi value={recorded ?? '—'} label="recorded" />
        <Kpi value={live.data?.enrolled ?? '—'} label="enrolled" />
        <Kpi value={current ? `${current.index}/${session.windows.length}` : '—'} label="window" />
      </View>
    </Card>
  );
}

function Kpi({ value, label }: { value: string | number; label: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.kpi, { color: c.label }]}>{value}</Text>
      <Text style={{ color: c.secondary, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 19, fontWeight: '600', marginTop: 6, letterSpacing: -0.3 },
  kpis: { flexDirection: 'row', marginTop: 12 },
  kpi: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4 },
});

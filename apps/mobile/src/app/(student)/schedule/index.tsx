// S02: the week (UC-02): pick a day, see its classes with where, with whom
// and how attendance went.

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState, Group, QueryView, Screen, useColors } from '@/components/ui';
import { ClassRow } from '@/features/student/ClassRow';
import { DayStrip } from '@/features/student/DayStrip';
import { keys, useMyRecords, useMySchedule } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { addDays, longDay, sameDay, shortDay, startOfWeek } from '@/lib/format';

const todayIndex = () => (new Date().getDay() + 6) % 7;
const ON_FOCUS = [['schedule'], keys.myRecords()] as const;

export default function Schedule() {
  const c = useColors();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [selected, setSelected] = useState(todayIndex);
  const schedule = useMySchedule(weekStart, addDays(weekStart, 7));
  const records = useMyRecords();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const bySession = useMemo(() => new Map(records.data?.items.map((r) => [r.sessionId, r]) ?? []), [records.data]);
  const thisWeek = sameDay(weekStart, startOfWeek(new Date()));
  useRefreshOnFocus(ON_FOCUS);

  const moveWeek = (delta: number) => {
    setWeekStart(delta === 0 ? startOfWeek(new Date()) : addDays(weekStart, delta * 7));
    setSelected(delta === 0 ? todayIndex() : 0);
  };

  return (
    <Screen title="Schedule" refreshing={schedule.isRefetching} onRefresh={() => void schedule.refetch()}>
      <View style={styles.weekNav}>
        <Pressable onPress={() => moveWeek(-1)} accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color={c.blue} />
        </Pressable>
        <Text style={[styles.range, { color: c.label }]}>
          {shortDay(weekStart)} – {shortDay(addDays(weekStart, 6))}
        </Text>
        <Pressable onPress={() => moveWeek(1)} accessibilityRole="button" accessibilityLabel="Next week" hitSlop={10}>
          <Ionicons name="chevron-forward" size={22} color={c.blue} />
        </Pressable>
      </View>
      {!thisWeek ? (
        <Pressable onPress={() => moveWeek(0)} accessibilityRole="button" style={styles.today}>
          <Text style={{ color: c.blue, fontSize: 15 }}>Today</Text>
        </Pressable>
      ) : null}

      <QueryView query={schedule}>
        {(sessions) => {
          const perDay = days.map((d) =>
            sessions.filter((s) => sameDay(s.startsAt, d)).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
          );
          const day = perDay[selected] ?? [];
          return (
            <>
              <DayStrip days={days} selected={selected} onSelect={setSelected} counts={perDay.map((list) => list.length)} />
              {day.length > 0 ? (
                <Group header={longDay(days[selected])}>
                  {day.map((s) => (
                    <ClassRow
                      key={s.id}
                      session={s}
                      record={bySession.get(s.id)}
                      onPress={() => router.push(`/schedule/session/${s.id}`)}
                    />
                  ))}
                </Group>
              ) : (
                <EmptyState icon="calendar-outline" title="No classes" message={longDay(days[selected])} />
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 20, marginTop: 10 },
  range: { fontSize: 17, fontWeight: '600' },
  today: { alignSelf: 'center', marginTop: 4 },
});

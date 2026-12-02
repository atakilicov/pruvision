// I09: the class list of one session. During the lecture it shows who has
// checked in so far; the instructor can mark anyone present or absent by hand
// (no phone, Bluetooth trouble, left early), during the lecture or later.

import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, DetailHeader, EmptyState, Group, QueryView, Row, Screen, Segmented, useColors } from '@/components/ui';
import { RECORD_STATUS } from '@/features/attendance/labels';
import { countsPresent, MarkSheet } from '@/features/instructor/MarkSheet';
import { useSession, useSessionRecords, type AttendanceRecord, type ClassSession } from '@/lib/api/queries';
import { day } from '@/lib/format';

type Filter = 'all' | 'present' | 'open' | 'absent';

export default function Students() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession(id, 15_000);
  return <QueryView query={session}>{(s) => <Roster session={s} />}</QueryView>;
}

function group(status: AttendanceRecord['status']): Exclude<Filter, 'all'> {
  if (countsPresent(status)) return 'present';
  if (status === 'REJECTED') return 'absent';
  return 'open';
}

function Roster({ session }: { session: ClassSession }) {
  const c = useColors();
  const running = session.state === 'ACTIVE' || session.state === 'PAUSED';
  const records = useSessionRecords(session.id, (list) => running || list.some((r) => r.status === 'PENDING'));
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AttendanceRecord | null>(null);
  const total = session.windows.length;

  const counts = useMemo(() => {
    const out = { present: 0, open: 0, absent: 0 };
    for (const r of records.data ?? []) out[group(r.status)] += 1;
    return out;
  }, [records.data]);

  if (session.state === 'SCHEDULED' || session.state === 'CANCELLED') {
    return (
      <Screen>
        <EmptyState
          icon="people-outline"
          title="No list yet"
          message={
            session.state === 'CANCELLED'
              ? 'This session was cancelled.'
              : 'The class list opens when the session starts.'
          }
        />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={() => void records.refetch()} refreshing={records.isRefetching}>
      <DetailHeader
        overline={`${session.courseCode} · ${day(session.startsAt)} · ${session.roomName}`}
        title="Students"
        meta={
          <Text style={{ color: c.secondary, fontSize: 14 }}>
            {counts.present} present · {counts.open} {running ? 'not yet' : 'open'} · {counts.absent} absent
          </Text>
        }
      />
      <View style={styles.controls}>
        <TextInput
          style={[styles.search, { backgroundColor: c.fill, color: c.label }]}
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name or number"
          placeholderTextColor={c.secondary}
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel="Search students"
        />
        <Segmented<Filter>
          items={[
            { value: 'all', label: 'All' },
            { value: 'present', label: 'Present' },
            { value: 'open', label: running ? 'Not yet' : 'Open' },
            { value: 'absent', label: 'Absent' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      <QueryView query={records}>
        {(list) => {
          const needle = search.trim().toLocaleLowerCase('tr');
          const shown = list
            .filter((r) => filter === 'all' || group(r.status) === filter)
            .filter(
              (r) =>
                !needle ||
                (r.studentName ?? '').toLocaleLowerCase('tr').includes(needle) ||
                (r.memberNumber ?? '').includes(needle),
            )
            .sort((a, b) => (a.studentName ?? '').localeCompare(b.studentName ?? '', 'tr'));
          if (list.length === 0) {
            return <EmptyState icon="people-outline" title="No students" message="Nobody is enrolled in this course." />;
          }
          if (shown.length === 0) {
            return <Text style={[styles.none, { color: c.secondary }]}>No students match.</Text>;
          }
          return (
            <Group footer="Tap a student to mark them present or absent by hand. Your decision overrides the evidence.">
              {shown.map((r) => {
                const status = RECORD_STATUS[r.status];
                const seen = r.validWindows.length;
                return (
                  <Row
                    key={r.recordId}
                    title={r.studentName ?? 'Student'}
                    subtitle={[r.memberNumber, total ? `${seen} of ${total} windows` : null].filter(Boolean).join(' · ')}
                    right={<Badge label={running && r.status === 'PENDING' ? (seen > 0 ? 'Checking in' : 'Not yet') : status.label} tone={running && r.status === 'PENDING' ? (seen > 0 ? 'green' : 'gray') : status.tone} />}
                    onPress={() => setSelected(r)}
                    accessibilityLabel={`${r.studentName ?? 'Student'}, ${status.long}`}
                  />
                );
              })}
            </Group>
          );
        }}
      </QueryView>

      <MarkSheet record={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  controls: { marginHorizontal: 16, marginTop: 16, gap: 10 },
  search: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16 },
  none: { textAlign: 'center', marginTop: 28, fontSize: 15 },
});

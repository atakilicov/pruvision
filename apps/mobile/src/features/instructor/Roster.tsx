// I09: the class list of one session. During the lecture it shows who has
// checked in so far; the instructor can mark anyone present or absent by hand
// (no phone, Bluetooth trouble, left early), during the lecture or later.
// Shown as a screen of the Sessions tab and as a sheet over the broadcaster.

import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, DetailHeader, EmptyState, Group, QueryView, Row, Screen, Segmented, useColors } from '@/components/ui';
import { RECORD_STATUS } from '@/features/attendance/labels';
import { useSessionRecords, type ClassSession } from '@/lib/api/queries';
import { day } from '@/lib/format';

import { MarkSheet } from './MarkSheet';
import { isRunning, presence, tally, type Presence } from './rules';

type Filter = 'all' | Presence;

export function Roster({ session }: { session: ClassSession }) {
  const c = useColors();
  const running = isRunning(session);
  const records = useSessionRecords(session.id, (list) => running || list.some((r) => r.status === 'PENDING'));
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const total = session.windows.length;
  const counts = tally(records.data ?? [], running);
  // From the list, so the sheet always sends the version the server has now.
  const selected = records.data?.find((r) => r.recordId === selectedId) ?? null;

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
            {counts.present} {running ? 'checked in' : 'present'} · {counts.open} {running ? 'not yet' : 'open'} ·{' '}
            {counts.absent} absent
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
            { value: 'present', label: running ? 'Checked in' : 'Present' },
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
            .filter((r) => filter === 'all' || presence(r, running) === filter)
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
                const live = running && r.status === 'PENDING';
                return (
                  <Row
                    key={r.recordId}
                    title={r.studentName ?? 'Student'}
                    subtitle={[r.memberNumber, total ? `${seen} of ${total} windows` : null].filter(Boolean).join(' · ')}
                    right={
                      <Badge
                        label={live ? (seen > 0 ? 'Checking in' : 'Not yet') : status.label}
                        tone={live ? (seen > 0 ? 'green' : 'gray') : status.tone}
                      />
                    }
                    onPress={() => setSelectedId(r.recordId)}
                    accessibilityLabel={`${r.studentName ?? 'Student'}, ${live ? (seen > 0 ? 'checking in' : 'not yet') : status.long}`}
                  />
                );
              })}
            </Group>
          );
        }}
      </QueryView>

      <MarkSheet record={selected} onClose={() => setSelectedId(null)} />
    </Screen>
  );
}

/**
 * The class list over the broadcaster (I03). A sheet of that screen rather
 * than a route of the Sessions tab: the broadcaster must stay mounted, since
 * the phone stops broadcasting when it goes away.
 */
export function RosterSheet({ session, visible, onClose }: { session: ClassSession | undefined; visible: boolean; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background }}>
        {/* An iOS sheet starts below the status bar; an Android modal covers it. */}
        <View style={[styles.bar, { paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 14 }]}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.blue, fontSize: 17, fontWeight: '600' }}>Done</Text>
          </Pressable>
        </View>
        {session && visible ? <Roster session={session} /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  controls: { marginHorizontal: 16, marginTop: 16, gap: 10 },
  search: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16 },
  none: { textAlign: 'center', marginTop: 28, fontSize: 15 },
  bar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 6 },
});

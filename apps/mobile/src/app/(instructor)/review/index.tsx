// I05: Review Required records of the instructor's courses (UC-09). Window
// dots summarise the evidence; several records can be decided together.

import { Ionicons } from '@expo/vector-icons';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Button,
  EmptyState,
  Group,
  QueryView,
  ReasonSheet,
  Row,
  Screen,
  WindowDots,
  useColors,
} from '@/components/ui';
import { invalidateDecided } from '@/features/instructor/commands';
import { api, call } from '@/lib/api/client';
import { describeError } from '@/lib/api/problem';
import { keys, useReviewQueue, type AttendanceRecord } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { shortDay } from '@/lib/format';

type Decision = 'APPROVED' | 'REJECTED';

// Shown again (tab chosen, a detail closed): what is stale is read again.
const ON_FOCUS = [['review-queue']] as const;

export default function ReviewQueue() {
  useRefreshOnFocus(ON_FOCUS);
  const c = useColors();
  const qc = useQueryClient();
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const queue = useReviewQueue(sessionId);
  const items = useMemo(() => queue.data?.items ?? [], [queue.data]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deciding, setDeciding] = useState<Decision | null>(null);

  // Held windows per session, for the dots.
  const sessionIds = [...new Set(items.map((r) => r.sessionId))];
  const sessions = useQueries({
    queries: sessionIds.map((id) => ({
      queryKey: keys.session(id),
      queryFn: () => call(api.GET('/api/v1/sessions/{id}', { params: { path: { id } } })),
      staleTime: 5 * 60_000,
    })),
  });
  const held = new Map(sessions.flatMap((q) => (q.data ? [[q.data.id, q.data.windows.map((w) => w.index)] as const] : [])));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Answers whether the decision was saved; if not, the sheet stays with the reason.
  const decide = async (decision: Decision, reason: string): Promise<boolean> => {
    const chosen = items.filter((r) => selected.has(r.recordId));
    try {
      const { results } = await call(
        api.POST('/api/v1/reviews/bulk', { body: { decision, reason, recordIds: [...selected] } }),
      );
      const decided = results.filter((r) => r.outcome === 'DECIDED').length;
      const skipped = results.length - decided;
      Alert.alert(
        `${decided} ${decided === 1 ? 'record' : 'records'} ${decision === 'APPROVED' ? 'approved' : 'rejected'}`,
        skipped > 0 ? `${skipped} could not be decided: late evidence may already have decided them.` : undefined,
      );
      setSelected(new Set());
      setSelecting(false);
      setDeciding(null);
      return true;
    } catch (e) {
      Alert.alert('Could not save the decision', describeError(e));
      return false;
    } finally {
      // Also the summary and the class list of those sessions, and the course report.
      invalidateDecided(qc, chosen);
    }
  };

  const courses = [...new Set(items.map((r) => r.courseCode).filter(Boolean))].join(' · ');

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            items.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSelecting(!selecting);
                  setSelected(new Set());
                }}
                accessibilityRole="button"
              >
                <Text style={{ color: c.blue, fontSize: 17 }}>{selecting ? 'Cancel' : 'Select'}</Text>
              </Pressable>
            ) : null,
        }}
      />
      <Screen
        title="Review"
        subtitle={queue.data ? `${items.length} ${items.length === 1 ? 'record' : 'records'}${sessionId ? ' in this session' : ''}` : undefined}
        refreshing={queue.isRefetching}
        onRefresh={() => void queue.refetch()}
      >
        {sessionId ? (
          <View style={{ marginHorizontal: 12, marginTop: 4, alignItems: 'flex-start' }}>
            <Button title="Show all sessions" kind="plain" onPress={() => router.setParams({ sessionId: undefined })} />
          </View>
        ) : null}
        <QueryView query={queue}>
          {() =>
            items.length === 0 ? (
              <EmptyState icon="checkmark-done-outline" title="Nothing to review" message="Records that need your decision appear here." />
            ) : (
              <Group
                header={courses || undefined}
                footer="Late evidence received before your decision is evaluated automatically and removes the record from this list."
              >
                {items.map((r) => (
                  <QueueRow
                    key={r.recordId}
                    record={r}
                    windows={held.get(r.sessionId)}
                    selecting={selecting}
                    selected={selected.has(r.recordId)}
                    onPress={() => (selecting ? toggle(r.recordId) : router.push(`/review/${r.recordId}`))}
                  />
                ))}
              </Group>
            )
          }
        </QueryView>
        {selecting ? (
          <View style={styles.bulk}>
            <Button title={`Reject (${selected.size})`} kind="tintedRed" disabled={selected.size === 0} onPress={() => setDeciding('REJECTED')} style={{ flex: 1 }} />
            <Button title={`Approve (${selected.size})`} disabled={selected.size === 0} onPress={() => setDeciding('APPROVED')} style={{ flex: 1 }} />
          </View>
        ) : null}
      </Screen>
      <ReasonSheet
        visible={deciding !== null}
        title={deciding === 'APPROVED' ? `Approve ${selected.size} records` : `Reject ${selected.size} records`}
        message="One reason is stored for each record. Students are notified."
        confirmLabel={deciding === 'APPROVED' ? 'Approve' : 'Reject'}
        destructive={deciding === 'REJECTED'}
        minLength={3}
        onCancel={() => setDeciding(null)}
        onConfirm={(reason) => decide(deciding!, reason)}
      />
    </>
  );
}

function QueueRow({
  record,
  windows,
  selecting,
  selected,
  onPress,
}: {
  record: AttendanceRecord;
  windows: number[] | undefined;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const valid = new Set(record.validWindows);
  return (
    <Row
      title={record.studentName ?? record.memberNumber ?? 'Student'}
      subtitle={`${record.courseCode ?? ''} · ${record.sessionStartsAt ? shortDay(record.sessionStartsAt) : ''}`}
      lead={
        selecting ? (
          <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? c.blue : c.tertiary} />
        ) : undefined
      }
      right={
        windows ? (
          <WindowDots compact states={windows.map((i) => (valid.has(i) ? 'ok' : 'miss'))} />
        ) : (
          `${record.validWindowCount} valid`
        )
      }
      chevron={!selecting}
      onPress={onPress}
      accessibilityLabel={`${record.studentName ?? 'Student'}, ${record.validWindowCount} windows recorded${selecting ? (selected ? ', selected' : ', not selected') : ''}`}
    />
  );
}

const styles = StyleSheet.create({
  bulk: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 18 },
});

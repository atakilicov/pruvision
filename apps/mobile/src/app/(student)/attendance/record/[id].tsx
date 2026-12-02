// S06: one record, window by window, and the instructor's decision (UC-05, UC-09).
// No location or raw signal data is shown because none is stored.

import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { DetailHeader, Group, Note, QueryView, Row, Screen, TileIcon, useColors } from '@/components/ui';
import { RECORD_STATUS, reasonText, sourceLabel } from '@/features/attendance/labels';
import { useMyRecord, useSession, type RecordDetail } from '@/lib/api/queries';
import { day, time } from '@/lib/format';

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const record = useMyRecord(id);
  return <QueryView query={record}>{(r) => <Detail record={r} refetch={() => void record.refetch()} />}</QueryView>;
}

function Detail({ record, refetch }: { record: RecordDetail; refetch: () => void }) {
  const c = useColors();
  const session = useSession(record.sessionId);
  const status = RECORD_STATUS[record.status];
  const indexes = session.data?.windows.map((w) => w.index) ?? [...new Set(record.evidence.map((e) => e.windowIndex))].sort((a, b) => a - b);
  const review = [...record.reviews].sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))[0];

  return (
    <Screen onRefresh={refetch}>
      <DetailHeader
        overline={[record.courseCode, record.sessionStartsAt && day(record.sessionStartsAt), session.data?.roomName]
          .filter(Boolean)
          .join(' · ')}
        title={status.long}
      />

      {record.status === 'REVIEW_REQUIRED' ? (
        <Note text="Fewer windows were recorded than the policy requires, so your instructor reviews this record. It does not count against you until they decide." />
      ) : null}

      <Group header="Evidence">
        {indexes.map((index) => {
          const items = record.evidence.filter((e) => e.windowIndex === index);
          const valid = items.filter((e) => e.status === 'VALID').sort((a, b) => a.observedAt.localeCompare(b.observedAt))[0];
          const excluded = items.find((e) => e.status === 'EXCLUDED');
          return (
            <Row
              key={index}
              title={`Window ${index}`}
              subtitle={
                valid
                  ? sourceLabel(valid.source)
                  : excluded
                    ? `Not counted: ${reasonText(excluded.exclusionReason).replace(/\.$/, '').toLowerCase()}`
                    : 'No evidence'
              }
              right={
                valid ? (
                  <View style={styles.ok}>
                    <Ionicons name="checkmark" size={15} color={c.green} />
                    <Text style={{ color: c.green, fontSize: 14, fontWeight: '500' }}>{time(valid.observedAt)}</Text>
                  </View>
                ) : (
                  <Text style={{ color: c.secondary }}>—</Text>
                )
              }
            />
          );
        })}
      </Group>

      {review ? (
        <>
          <Text style={[styles.groupHeader, { color: c.secondary }]}>INSTRUCTOR DECISION</Text>
          <View style={[styles.decision, { backgroundColor: c.surface }]}>
            <TileIcon name={review.decision === 'APPROVED' ? 'checkmark' : 'close'} tone={review.decision === 'APPROVED' ? 'blue' : 'red'} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: c.label, fontWeight: '600', fontSize: 16 }}>
                {review.decision === 'APPROVED' ? 'Approved by your instructor' : 'Rejected by your instructor'}
              </Text>
              <Text style={{ color: c.label, fontSize: 15 }}>“{review.reason}”</Text>
              <Text style={{ color: c.secondary, fontSize: 13 }}>
                {day(review.decidedAt)} · {time(review.decidedAt)}
              </Text>
            </View>
          </View>
          <Text style={[styles.footer, { color: c.secondary }]}>
            Decisions are stored in the audit trail. Contact your instructor if something looks wrong.
          </Text>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  ok: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  groupHeader: { fontSize: 13, marginHorizontal: 32, marginTop: 22, marginBottom: 7 },
  decision: { flexDirection: 'row', gap: 12, marginHorizontal: 16, borderRadius: 10, padding: 14 },
  footer: { fontSize: 13, marginHorizontal: 32, marginTop: 7, lineHeight: 18 },
});

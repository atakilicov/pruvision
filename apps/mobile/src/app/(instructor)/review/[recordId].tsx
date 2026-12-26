// I06: approve or reject with a mandatory reason (UC-09). The decision goes
// to the audit trail and the student is notified.

import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Button, DetailHeader, Group, QueryView, Row, Screen, useColors } from '@/components/ui';
import { RECORD_STATUS, sourceLabel } from '@/features/attendance/labels';
import { invalidateDecided } from '@/features/instructor/commands';
import { api, call } from '@/lib/api/client';
import { describeError, isApiError } from '@/lib/api/problem';
import { keys, useRecord, useSession, type RecordDetail } from '@/lib/api/queries';
import { day, time } from '@/lib/format';

export default function ReviewDecision() {
  const { recordId } = useLocalSearchParams<{ recordId: string }>();
  const record = useRecord(recordId);
  return <QueryView query={record}>{(r) => <Decision record={r} />}</QueryView>;
}

function Decision({ record }: { record: RecordDetail }) {
  const c = useColors();
  const qc = useQueryClient();
  const session = useSession(record.sessionId);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const status = RECORD_STATUS[record.status];
  const windows = session.data?.windows.map((w) => w.index) ?? [];
  const required = session.data?.policy?.requiredCount;
  const reviewable = record.status === 'REVIEW_REQUIRED';
  // The API takes 3 to 500 characters.
  const reasonOk = reason.trim().length >= 3;

  const decide = async (decision: 'APPROVED' | 'REJECTED') => {
    setBusy(decision);
    try {
      await call(
        api.POST('/api/v1/records/{id}/reviews', {
          params: { path: { id: record.recordId }, header: { 'If-Match': `"${record.version}"` } },
          body: { decision, reason: reason.trim() },
        }),
      );
      invalidateDecided(qc, [record]);
      router.back();
    } catch (e) {
      Alert.alert(isApiError(e, 'RECORD_NOT_REVIEWABLE') ? 'Already decided' : 'Could not save the decision', describeError(e));
      void qc.invalidateQueries({ queryKey: keys.record(record.recordId) });
    } finally {
      setBusy(null);
    }
  };

  // Windows without valid evidence are collapsed into one row, as in the mock-up.
  const validByWindow = new Map(
    record.evidence
      .filter((e) => e.status === 'VALID')
      .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
      .reverse()
      .map((e) => [e.windowIndex, e]),
  );
  const missing = windows.filter((i) => !validByWindow.has(i));

  return (
    <Screen>
      <DetailHeader
        overline={[record.courseCode, record.sessionStartsAt && day(record.sessionStartsAt), session.data?.roomName]
          .filter(Boolean)
          .join(' · ')}
        title={record.studentName ?? record.memberNumber ?? 'Student'}
        meta={
          <>
            <Badge label={status.label} tone={status.tone} />
            <Text style={{ color: c.secondary, fontSize: 14 }}>
              {record.validWindowCount} of {windows.length || '?'} windows{required ? ` · ${required} required` : ''}
            </Text>
          </>
        }
      />

      <Group header="Evidence">
        {[...validByWindow.entries()]
          .sort(([a], [b]) => a - b)
          .map(([index, e]) => (
            <Row
              key={index}
              title={`Window ${index}`}
              subtitle={sourceLabel(e.source)}
              right={
                <View style={styles.ok}>
                  <Ionicons name="checkmark" size={15} color={c.green} />
                  <Text style={{ color: c.green, fontSize: 14, fontWeight: '500' }}>{time(e.observedAt)}</Text>
                </View>
              }
            />
          ))}
        {missing.length > 0 ? (
          <Row
            title={missing.length === 1 ? `Window ${missing[0]}` : `Windows ${missing.join(', ')}`}
            subtitle="No evidence received"
            right="—"
          />
        ) : null}
      </Group>

      {record.reviews.length > 0 ? (
        <Group header="History">
          {record.reviews.map((r) => (
            <Row
              key={r.decidedAt}
              title={r.decision === 'APPROVED' ? 'Approved' : 'Rejected'}
              subtitle={`“${r.reason}” · ${day(r.decidedAt)} ${time(r.decidedAt)}`}
            />
          ))}
        </Group>
      ) : null}

      {reviewable ? (
        <>
          <Text style={[styles.label, { color: c.secondary }]}>REASON (REQUIRED)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, color: c.label }]}
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Present, phone battery empty — confirmed in class."
            placeholderTextColor={c.tertiary}
            multiline
            maxLength={500}
            accessibilityLabel="Reason"
          />
          <Text style={[styles.footer, { color: c.secondary }]}>Recorded in the audit trail with your name and the time.</Text>
          <View style={styles.buttons}>
            <Button
              title="Reject"
              kind="tintedRed"
              disabled={!reasonOk || busy !== null}
              busy={busy === 'REJECTED'}
              onPress={() => void decide('REJECTED')}
              style={{ flex: 1 }}
            />
            <Button
              title="Approve"
              disabled={!reasonOk || busy !== null}
              busy={busy === 'APPROVED'}
              onPress={() => void decide('APPROVED')}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  ok: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  label: { fontSize: 13, marginHorizontal: 32, marginTop: 22, marginBottom: 7 },
  input: { minHeight: 96, borderRadius: 10, padding: 12, fontSize: 16, marginHorizontal: 16, textAlignVertical: 'top' },
  footer: { fontSize: 13, marginHorizontal: 32, marginTop: 7 },
  buttons: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 18 },
});

// I09: the instructor marks one student present or absent by hand. Typical
// reasons are one tap away, because this happens in front of the class; the
// reason is still required (FR-11) and goes to the audit trail.

import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Badge, Button, Segmented, useColors } from '@/components/ui';
import { RECORD_STATUS } from '@/features/attendance/labels';
import { describeError } from '@/lib/api/problem';
import type { AttendanceRecord } from '@/lib/api/queries';

import { useMarkRecord } from './commands';

type Choice = 'present' | 'absent';

const REASONS: Record<Choice, string[]> = {
  present: [
    'Present, phone not with them',
    'Present, Bluetooth did not work',
    'Arrived late, seen in class',
    'Present, confirmed in class',
  ],
  absent: ['Not in class', 'Left early', 'Phone in class without the student'],
};

/** Counted as present now (verified by evidence or approved by a person). */
export function countsPresent(status: AttendanceRecord['status']): boolean {
  return status === 'VERIFIED' || status === 'MANUALLY_APPROVED';
}

export function MarkSheet({ record, onClose }: { record: AttendanceRecord | null; onClose: () => void }) {
  // Keyed by record, so each student starts with a fresh choice and reason.
  return record ? <Sheet key={record.recordId} record={record} onClose={onClose} /> : null;
}

function Sheet({ record, onClose }: { record: AttendanceRecord; onClose: () => void }) {
  const c = useColors();
  const mark = useMarkRecord();
  const [choice, setChoice] = useState<Choice>(countsPresent(record.status) ? 'absent' : 'present');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const status = RECORD_STATUS[record.status];
  const unchanged =
    (choice === 'present' && countsPresent(record.status)) || (choice === 'absent' && record.status === 'REJECTED');

  const save = async () => {
    setBusy(true);
    try {
      await mark(record, choice === 'present', reason.trim());
      onClose();
    } catch (e) {
      Alert.alert('Could not save', describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.background }]}>
          <Text style={[styles.title, { color: c.label }]} numberOfLines={1}>
            {record.studentName ?? record.memberNumber ?? 'Student'}
          </Text>
          <View style={styles.meta}>
            <Badge label={status.label} tone={status.tone} />
            <Text style={{ color: c.secondary, fontSize: 13 }}>
              {record.memberNumber ? `${record.memberNumber} · ` : ''}
              {record.validWindowCount} {record.validWindowCount === 1 ? 'window' : 'windows'} with evidence
            </Text>
          </View>

          <View style={{ marginTop: 16 }}>
            <Segmented<Choice>
              items={[
                { value: 'present', label: 'Present', disabled: countsPresent(record.status) },
                { value: 'absent', label: 'Absent', disabled: record.status === 'REJECTED' },
              ]}
              value={choice}
              onChange={(v) => {
                setChoice(v);
                setReason('');
              }}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {REASONS[choice].map((r) => (
              <Pressable
                key={r}
                onPress={() => setReason(r)}
                accessibilityRole="button"
                style={[styles.chip, { backgroundColor: reason === r ? `${c.blue}26` : c.surface }]}
              >
                <Text style={{ color: reason === r ? c.blue : c.label, fontSize: 14 }}>{r}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, color: c.label }]}
            value={reason}
            onChangeText={setReason}
            placeholder="Reason (required)"
            placeholderTextColor={c.tertiary}
            multiline
            accessibilityLabel="Reason"
          />
          <Text style={[styles.note, { color: c.secondary }]}>
            Overrides the evidence. Recorded in the audit trail with your name and the time; the student is notified.
          </Text>
          <View style={styles.buttons}>
            <Button title="Cancel" kind="plain" onPress={onClose} style={{ flex: 1 }} />
            <Button
              title={choice === 'present' ? 'Mark present' : 'Mark absent'}
              kind={choice === 'present' ? 'primary' : 'destructive'}
              disabled={unchanged || reason.trim().length < 3}
              busy={busy}
              onPress={() => void save()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 34 },
  title: { fontSize: 20, fontWeight: '700' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  chips: { gap: 8, paddingTop: 14 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  input: { minHeight: 72, borderRadius: 10, padding: 12, fontSize: 16, marginTop: 12, textAlignVertical: 'top' },
  note: { fontSize: 13, marginTop: 8, lineHeight: 18 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
});

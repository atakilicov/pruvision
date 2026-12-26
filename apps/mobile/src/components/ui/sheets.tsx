// Bottom sheets: a mandatory reason (reviews, cancelling) and a simple picker.
// Alert.prompt exists only on iOS, so both are plain modals.

import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './controls';
import { Group, Row } from './list';
import { useColors } from './theme';

export function ReasonSheet({
  visible,
  title,
  message,
  confirmLabel,
  destructive,
  minLength = 1,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Shortest reason the server accepts (3 for reviews). */
  minLength?: number;
  onCancel: () => void;
  /** Answer `false` when nothing was saved: the sheet then keeps what was typed. */
  onConfirm: (reason: string) => Promise<void | boolean> | void | boolean;
}) {
  const c = useColors();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const cancel = () => {
    setReason('');
    onCancel();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={cancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.background }]}>
          <Text style={[styles.title, { color: c.label }]}>{title}</Text>
          {message ? <Text style={[styles.message, { color: c.secondary }]}>{message}</Text> : null}
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, color: c.label }]}
            value={reason}
            onChangeText={setReason}
            placeholder="Reason (required)"
            placeholderTextColor={c.tertiary}
            multiline
            autoFocus
            accessibilityLabel="Reason"
          />
          <Text style={[styles.message, { color: c.secondary }]}>Recorded in the audit trail with your name and the time.</Text>
          <View style={styles.buttons}>
            <Button title="Cancel" kind="plain" onPress={cancel} style={{ flex: 1 }} />
            <Button
              title={confirmLabel}
              kind={destructive ? 'destructive' : 'primary'}
              disabled={reason.trim().length < minLength}
              busy={busy}
              style={{ flex: 1 }}
              onPress={async () => {
                setBusy(true);
                try {
                  if ((await onConfirm(reason.trim())) !== false) setReason('');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function PickerSheet<T extends string>({
  visible,
  title,
  options,
  value,
  onPick,
  onCancel,
}: {
  visible: boolean;
  title: string;
  options: { value: T; label: string; detail?: string }[];
  value: T | undefined;
  onPick: (value: T) => void;
  onCancel: () => void;
}) {
  const c = useColors();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.background, paddingHorizontal: 0 }]}>
          <Text style={[styles.title, { color: c.label, marginHorizontal: 20 }]}>{title}</Text>
          <Group>
            {options.map((o) => (
              <Row
                key={o.value}
                title={o.label}
                subtitle={o.detail}
                chevron={false}
                right={o.value === value ? <Text style={{ color: c.blue, fontSize: 17 }}>✓</Text> : undefined}
                onPress={() => onPick(o.value)}
              />
            ))}
          </Group>
          <View style={{ marginHorizontal: 16, marginTop: 12 }}>
            <Button title="Cancel" kind="plain" onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 34 },
  title: { fontSize: 20, fontWeight: '700' },
  message: { fontSize: 13, marginTop: 6, lineHeight: 18 },
  input: { minHeight: 96, borderRadius: 10, padding: 12, fontSize: 16, marginTop: 14, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
});

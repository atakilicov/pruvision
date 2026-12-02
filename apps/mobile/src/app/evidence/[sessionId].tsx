// S04: additional evidence with the QR code on the classroom display or the
// instructor's screen (UC-04). A code is valid for its session and window
// only, and the server checks its own receive time, so it is sent at once.

import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Segmented, TileIcon } from '@/components/ui';
import { reasonText } from '@/features/attendance/labels';
import { useSession } from '@/lib/api/queries';
import { collector } from '@/lib/evidence/collector';
import { parseQrPayload } from '@/lib/evidence/qr';
import { time } from '@/lib/format';

type Result = { ok: boolean; title: string; text: string };

export default function AddEvidence() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const session = useSession(sessionId);
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<'qr' | 'nfc'>('qr');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const handling = useRef(false);

  const onScan = async ({ data }: BarcodeScanningResult) => {
    if (handling.current || result) return;
    const qr = parseQrPayload(data);
    if (!qr) return;
    handling.current = true;
    setBusy(true);
    try {
      if (qr.sessionId !== sessionId) {
        setResult({ ok: false, title: 'Another session', text: 'This code belongs to a different session.' });
        return;
      }
      const outcome = await collector.submitQr(sessionId, qr.payload);
      if (!outcome) {
        setResult({
          ok: false,
          title: 'Not sent yet',
          text: 'There is no connection. A QR code counts only if it reaches PRUVISION during its window.',
        });
      } else if (outcome.status === 'ACCEPTED' || outcome.status === 'DUPLICATE') {
        setResult({
          ok: true,
          title: 'Evidence recorded',
          text: [
            outcome.windowIndex ? `Window ${outcome.windowIndex}` : null,
            session.data ? `Room ${session.data.roomName}` : null,
            time(new Date()),
          ]
            .filter(Boolean)
            .join(' · '),
        });
      } else {
        setResult({ ok: false, title: 'Not recorded', text: reasonText(outcome.reason) });
      }
    } finally {
      setBusy(false);
      handling.current = false;
    }
  };

  return (
    <View style={styles.page}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.top}>
          <Pressable onPress={() => router.back()} accessibilityLabel="Close" hitSlop={10} style={styles.close}>
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
          <Text style={styles.title}>Add evidence</Text>
          <View style={{ width: 32 }} />
        </View>
        <View style={styles.segment}>
          <Segmented
            items={[
              { value: 'qr', label: 'QR code' },
              { value: 'nfc', label: 'NFC tag', disabled: true },
            ]}
            value={mode}
            onChange={setMode}
          />
        </View>

        <View style={styles.finder}>
          {permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={result ? undefined : (e) => void onScan(e)}
            />
          ) : (
            <View style={styles.ask}>
              <Text style={styles.askText}>PRUVISION needs the camera to read the code on the classroom display.</Text>
              <Button title="Allow camera" kind="glass" onPress={() => void requestPermission()} />
            </View>
          )}
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
          {busy ? <ActivityIndicator color="#fff" size="large" /> : null}
        </View>
        <Text style={styles.help}>Point the camera at the code on the classroom display.</Text>

        {result ? (
          <View style={styles.toast}>
            <TileIcon name={result.ok ? 'checkmark' : 'alert'} tone={result.ok ? 'green' : 'orange'} />
            <View style={{ flex: 1 }}>
              <Text style={styles.toastTitle}>{result.title}</Text>
              <Text style={styles.toastText}>{result.text}</Text>
            </View>
            {result.ok ? (
              <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.toastAction}>Done</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setResult(null)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.toastAction}>Retry</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

const CORNER = { position: 'absolute' as const, width: 34, height: 34, borderColor: '#fff' };

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 17, fontWeight: '600' },
  segment: { marginHorizontal: 60, marginTop: 16 },
  finder: {
    alignSelf: 'center',
    width: 260,
    height: 260,
    marginTop: 40,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111',
  },
  ask: { padding: 24, gap: 16, alignItems: 'stretch' },
  askText: { color: '#fff', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  tl: { ...CORNER, top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 },
  tr: { ...CORNER, top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 },
  bl: { ...CORNER, bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 },
  br: { ...CORNER, bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 },
  corner: {},
  help: { color: 'rgba(255,255,255,0.75)', fontSize: 15, textAlign: 'center', marginTop: 24, marginHorizontal: 40 },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(44,44,46,0.96)',
  },
  toastTitle: { color: '#fff', fontSize: 16, fontWeight: '600' },
  toastText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, marginTop: 2 },
  toastAction: { color: '#0A84FF', fontSize: 17, fontWeight: '600' },
});

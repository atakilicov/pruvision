// The QR code of the current window for additional evidence (UC-04), shown on
// the instructor's screen. It changes with the window, so it is re-fetched
// when it expires.

import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useColors } from '@/components/ui';
import { api, call } from '@/lib/api/client';
import { describeError } from '@/lib/api/problem';
import { keys } from '@/lib/api/queries';
import { time } from '@/lib/format';

export function QrPanel({ sessionId, dark }: { sessionId: string; dark?: boolean }) {
  const c = useColors();
  const qr = useQuery({
    queryKey: keys.qr(sessionId),
    queryFn: () => call(api.GET('/api/v1/sessions/{id}/qr', { params: { path: { id: sessionId } } })),
    refetchInterval: (q) => {
      const expires = q.state.data ? Date.parse(q.state.data.expiresAt) - Date.now() : 0;
      return Math.max(2000, Math.min(expires + 500, 30_000));
    },
  });
  const text = dark ? '#fff' : c.label;
  const muted = dark ? 'rgba(255,255,255,0.65)' : c.secondary;
  // After a failed refresh (paused, between windows) the last code is expired: do not show it.
  if (!qr.data || qr.isError) {
    return <Text style={[styles.note, { color: muted }]}>{qr.isError ? describeError(qr.error) : 'Loading QR code…'}</Text>;
  }
  return (
    <View style={styles.box} accessible accessibilityLabel={`QR code for window ${qr.data.windowIndex}`}>
      <View style={styles.code}>
        <QRCode value={qr.data.payload} size={168} />
      </View>
      <Text style={[styles.title, { color: text }]}>Window {qr.data.windowIndex}</Text>
      <Text style={[styles.note, { color: muted }]}>Valid until {time(qr.data.expiresAt)} · for students whose phone cannot detect Bluetooth</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 6, marginTop: 18 },
  code: { padding: 12, backgroundColor: '#fff', borderRadius: 14 },
  title: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  note: { fontSize: 13, textAlign: 'center', marginHorizontal: 32 },
});

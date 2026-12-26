// The camera window that reads QR codes: evidence (S04) and device setup.

import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';

export function QrFinder({
  reason,
  onScan,
  busy = false,
}: {
  /** Why the camera is needed, shown before it is allowed. */
  reason: string;
  /** Undefined pauses reading. */
  onScan?: (text: string) => void;
  busy?: boolean;
}) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  // Refused for good, the system no longer asks: the way on is its settings,
  // and the answer given there is read when the app is back.
  const blocked = permission ? !permission.granted && !permission.canAskAgain : false;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);
  return (
    <View style={styles.finder}>
      {permission?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          // iOS: the default is a combined camera that opened on the ultra-wide lens (0.5x).
          selectedLens="AVCaptureDeviceTypeBuiltInWideAngleCamera"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onScan ? ({ data }) => onScan(data) : undefined}
        />
      ) : (
        <View style={styles.ask}>
          <Text style={styles.askText}>{reason}</Text>
          <Button
            title="Allow camera"
            kind="glass"
            onPress={() => void (blocked ? Linking.openSettings() : requestPermission())}
          />
        </View>
      )}
      <View style={[styles.corner, styles.tl]} />
      <View style={[styles.corner, styles.tr]} />
      <View style={[styles.corner, styles.bl]} />
      <View style={[styles.corner, styles.br]} />
      {busy ? <ActivityIndicator color="#fff" size="large" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  finder: {
    alignSelf: 'center',
    width: 260,
    height: 260,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111',
  },
  ask: { padding: 24, gap: 16, alignItems: 'stretch' },
  askText: { color: '#fff', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 },
});

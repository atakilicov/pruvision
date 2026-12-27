// Puts a Physical Master on a Wi-Fi network from the instructor's phone: scan
// the code on its display, pick a network the device sees, type the password.
// The phone talks to the device over Bluetooth (sdd/device-protocol.md §1.2).

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { QrFinder } from '@/components/QrFinder';
import { Button, Group, Hint, Row, TileIcon, layout, radius, useColors } from '@/components/ui';
import { API_ORIGIN } from '@/config';
import { SetupDevice, describeSetupError, joinNetwork, needsNewCode } from '@/lib/setup/device';
import { parseSetupCode, type SetupInfo, type SetupNetwork } from '@/lib/setup/protocol';

type Step =
  | { at: 'code' }
  | { at: 'connecting' }
  | { at: 'networks'; networks: SetupNetwork[] }
  | { at: 'password'; networks: SetupNetwork[]; ssid: string | null }
  | { at: 'joining'; ssid: string }
  | { at: 'done'; info: SetupInfo };

export default function DeviceSetup() {
  const c = useColors();
  const [step, setStep] = useState<Step>({ at: 'code' });
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const device = useRef<SetupDevice | null>(null);
  const gone = useRef(false);
  const reading = useRef(false);

  const disconnect = () => {
    void device.current?.close();
    device.current = null;
  };
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      disconnect();
    };
  }, []);

  /** Back to the code when the connection is lost, else to `retry`. */
  const fail = (e: unknown, retry: Step) => {
    if (gone.current) return;
    setError(describeSetupError(e));
    if (needsNewCode(e)) {
      disconnect();
      setStep({ at: 'code' });
    } else {
      setStep(retry);
    }
  };

  const onCode = async (text: string) => {
    const code = parseSetupCode(text);
    // The camera reports the same code many times before the next render.
    if (!code || reading.current) return;
    reading.current = true;
    setError(null);
    setStep({ at: 'connecting' });
    try {
      const connected = await SetupDevice.connect(code);
      if (gone.current) return void connected.close();
      device.current = connected;
      setInfo(await connected.info());
      const networks = await connected.scan();
      if (!gone.current) setStep({ at: 'networks', networks });
    } catch (e) {
      disconnect();
      fail(e, { at: 'code' });
    } finally {
      reading.current = false;
    }
  };

  const rescan = async (current: SetupNetwork[]) => {
    if (!device.current) return;
    setScanning(true);
    setError(null);
    try {
      const networks = await device.current.scan();
      if (!gone.current) setStep({ at: 'networks', networks });
    } catch (e) {
      fail(e, { at: 'networks', networks: current });
    } finally {
      setScanning(false);
    }
  };

  const join = async (name: string, secret: string, retry: Step) => {
    if (!device.current) return;
    setError(null);
    setStep({ at: 'joining', ssid: name });
    try {
      const online = await joinNetwork(device.current, {
        ssid: name,
        password: secret,
        // A registered device keeps its server; a new one gets the server of this app.
        apiUrl: info?.deviceId ? undefined : API_ORIGIN,
      });
      if (gone.current) return;
      setPassword('');
      disconnect();
      setStep({ at: 'done', info: online });
    } catch (e) {
      fail(e, retry);
    }
  };

  const pick = (network: SetupNetwork, networks: SetupNetwork[]) => {
    setError(null);
    setPassword('');
    if (network.secure) setStep({ at: 'password', networks, ssid: network.ssid });
    else void join(network.ssid, '', { at: 'networks', networks });
  };

  const field = [styles.input, { backgroundColor: c.surface, color: c.label }];
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.bar}>
        <Text style={[styles.title, { color: c.label }]} accessibilityRole="header">
          Device Wi-Fi
        </Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: c.blue, fontSize: 17, fontWeight: '600' }}>{step.at === 'done' ? 'Done' : 'Cancel'}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {error ? <Hint icon="alert-circle-outline" tone="red" text={error} /> : null}

        {step.at === 'code' ? (
          <>
            <View style={{ marginTop: 28 }}>
              <QrFinder
                reason="PRUVISION needs the camera to read the code on the device."
                // After a failure the code is still in view: wait for the button.
                onScan={error ? undefined : (text) => void onCode(text)}
              />
            </View>
            {error ? (
              <View style={layout.buttons}>
                <Button title="Scan again" onPress={() => setError(null)} />
              </View>
            ) : null}
            <Text style={[styles.help, { color: c.secondary }]}>
              Point the camera at the code on the device. If there is no code, press its button once to restart it. The
              code appears when it finds no Wi-Fi.
            </Text>
          </>
        ) : null}

        {step.at === 'connecting' ? <Progress title="Connecting to the device" text="Stay close to it." /> : null}

        {step.at === 'networks' ? (
          <>
            <Group
              header="Networks the device sees"
              footer="Only 2.4 GHz networks work. For an iPhone hotspot, turn on Maximize Compatibility and keep the Personal Hotspot screen open."
            >
              {step.networks.map((n) => (
                <Row
                  key={n.ssid}
                  title={n.ssid}
                  right={n.secure ? <Ionicons name="lock-closed" size={14} color={c.secondary} /> : undefined}
                  disabled={scanning}
                  onPress={() => pick(n, step.networks)}
                />
              ))}
              <Row
                title="Other network"
                disabled={scanning}
                onPress={() => {
                  setError(null);
                  setSsid('');
                  setPassword('');
                  setStep({ at: 'password', networks: step.networks, ssid: null });
                }}
              />
            </Group>
            <View style={layout.buttons}>
              <Button title="Search again" kind="tinted" busy={scanning} onPress={() => void rescan(step.networks)} />
            </View>
          </>
        ) : null}

        {step.at === 'password' ? (
          <>
            {step.ssid === null ? (
              <TextInput
                style={[field, { marginTop: 24 }]}
                value={ssid}
                onChangeText={setSsid}
                placeholder="Network name"
                placeholderTextColor={c.tertiary}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                accessibilityLabel="Network name"
              />
            ) : (
              <Text style={[styles.network, { color: c.label }]}>{step.ssid}</Text>
            )}
            <View>
              <TextInput
                style={[field, { marginTop: 12, paddingRight: 52 }]}
                value={password}
                onChangeText={setPassword}
                placeholder={step.ssid === null ? 'Password (empty for an open network)' : 'Password'}
                placeholderTextColor={c.tertiary}
                secureTextEntry={!visible}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="none"
                autoFocus={step.ssid !== null}
                accessibilityLabel="Password"
              />
              <Pressable
                onPress={() => setVisible((v) => !v)}
                style={styles.eye}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={visible ? 'Hide password' : 'Show password'}
              >
                <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.secondary} />
              </Pressable>
            </View>
            <View style={layout.buttons}>
              <Button
                title="Connect"
                disabled={step.ssid === null ? !ssid.trim() : password.length < 8}
                onPress={() => void join(step.ssid ?? ssid.trim(), password, step)}
              />
              <Button
                title="Choose another network"
                kind="plain"
                onPress={() => {
                  setError(null);
                  setStep({ at: 'networks', networks: step.networks });
                }}
              />
            </View>
          </>
        ) : null}

        {step.at === 'joining' ? (
          <Progress title={`Joining ${step.ssid}`} text="The device is trying the network. This can take half a minute." />
        ) : null}

        {step.at === 'done' ? (
          <View style={styles.center}>
            <TileIcon name="checkmark" tone="green" />
            <Text style={[styles.heading, { color: c.label }]}>The device is online</Text>
            <Text style={[styles.text, { color: c.secondary }]}>
              {step.info.serial} uses {step.info.wifi.ssid}.
              {step.info.deviceId
                ? ' It gets its schedule in a few seconds.'
                : ' Its screen shows a pairing code next. An administrator registers it with that code in the web panel.'}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Progress({ title, text }: { title: string; text: string }) {
  const c = useColors();
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" />
      <Text style={[styles.heading, { color: c.label }]}>{title}</Text>
      <Text style={[styles.text, { color: c.secondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6 },
  title: { fontSize: 20, fontWeight: '700' },
  help: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 24, marginHorizontal: 40 },
  network: { fontSize: 22, fontWeight: '700', marginHorizontal: 20, marginTop: 24 },
  input: { marginHorizontal: 16, borderRadius: radius.group, paddingHorizontal: 16, paddingVertical: 13, fontSize: 17 },
  eye: { position: 'absolute', right: 32, bottom: 14 },
  center: { alignItems: 'center', gap: 10, marginTop: 72, marginHorizontal: 40 },
  heading: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
});

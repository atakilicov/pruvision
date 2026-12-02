// M01: sign in with the institutional e-mail (UC-01).

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark, Button, useColors, Wordmark } from '@/components/ui';
import { confirmRebind } from '@/features/auth/confirm-rebind';
import { call, publicApi } from '@/lib/api/public';
import { describeError, isApiError } from '@/lib/api/problem';
import { useSession } from '@/lib/auth/hooks';
import { session } from '@/lib/auth/session';

export default function SignIn() {
  const c = useColors();
  const s = useSession();
  const [email, setEmail] = useState(s.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (rebind = false) => {
    setBusy(true);
    setError(null);
    try {
      await session.signIn(email.trim(), password, rebind);
      router.replace('/');
    } catch (e) {
      if (isApiError(e, 'DEVICE_BINDING_CONFLICT')) {
        confirmRebind(() => void submit(true));
      } else {
        setError(describeError(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!email.trim()) {
      setError('Enter your institutional e-mail first.');
      return;
    }
    try {
      await call(publicApi.POST('/api/v1/auth/password/forgot', { body: { email: email.trim() } }));
      Alert.alert('Check your e-mail', 'If an account exists for this address, we sent a link to reset the password.');
    } catch (e) {
      setError(describeError(e));
    }
  };

  const field = [styles.input, { backgroundColor: c.fill, color: c.label }];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="PRUVISION">
            <BrandMark size={64} color={c.label} decorative />
            <Wordmark height={18} color={c.label} decorative style={styles.wordmark} />
          </View>
          <Text style={[styles.tagline, { color: c.secondary }]}>Attendance that verifies itself.</Text>

          {s.notice ? <Text style={[styles.notice, { color: c.orange }]}>{s.notice}</Text> : null}

          <Text style={[styles.label, { color: c.secondary }]}>Institutional e-mail</Text>
          <TextInput
            style={field}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            placeholder="name@university.edu.tr"
            placeholderTextColor={c.tertiary}
            returnKeyType="next"
            accessibilityLabel="Institutional e-mail"
          />
          <Text style={[styles.label, { color: c.secondary }]}>Password</Text>
          <TextInput
            style={field}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            accessibilityLabel="Password"
          />
          {error ? (
            <Text style={[styles.error, { color: c.red }]} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <Button
            title="Sign in"
            onPress={() => void submit()}
            busy={busy}
            disabled={!email.trim() || !password}
            style={{ marginTop: 22 }}
          />
          <Pressable onPress={() => void forgot()} style={styles.link} accessibilityRole="link">
            <Text style={{ color: c.blue, fontSize: 15 }}>Forgot password?</Text>
          </Pressable>
          <View style={styles.foot}>
            <Ionicons name="lock-closed" size={13} color={c.secondary} />
            <Text style={[styles.footText, { color: c.secondary }]}>Processed under KVKK</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 48, paddingBottom: 24 },
  brand: { alignItems: 'center' },
  wordmark: { marginTop: 22 },
  tagline: { fontSize: 15, textAlign: 'center', marginTop: 10, marginBottom: 28 },
  notice: { fontSize: 14, textAlign: 'center', marginBottom: 12 },
  label: { fontSize: 13, marginTop: 14, marginBottom: 6, marginLeft: 4 },
  input: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, fontSize: 17 },
  error: { fontSize: 14, marginTop: 12 },
  link: { alignSelf: 'center', paddingVertical: 14 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 'auto', paddingTop: 24 },
  footText: { fontSize: 12 },
});

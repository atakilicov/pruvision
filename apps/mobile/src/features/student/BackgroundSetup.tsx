// Android: the three things the phone must allow so attendance is recorded
// with the app closed (lib/evidence/background.ts). Shown on Today until all
// are on, and always in Settings. On iOS only one rule applies (Settings).

import BackgroundAttendance, { type BackgroundStatus } from '@modules/attendance-background';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, Text } from 'react-native';

import { Group, Row, useColors } from '@/components/ui';
import { requestNotificationPermission } from '@/lib/ble/permissions';

export function useBackgroundStatus() {
  const [status, setStatus] = useState<BackgroundStatus | null>(() => BackgroundAttendance?.getStatus() ?? null);
  const refresh = useCallback(() => setStatus(BackgroundAttendance?.getStatus() ?? null), []);
  useEffect(() => {
    // Most steps happen in system settings; read again when the student comes back.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  return { status, refresh };
}

export function BackgroundSetup({ onlyWhenIncomplete }: { onlyWhenIncomplete?: boolean }) {
  const c = useColors();
  const { status, refresh } = useBackgroundStatus();
  if (Platform.OS === 'ios' && !onlyWhenIncomplete) {
    // Nothing to allow on iOS beyond Bluetooth; one rule to know.
    return (
      <Group
        header="Attendance in your pocket"
        footer="iOS wakes PRUVISION when you enter a classroom during a session. If you swipe PRUVISION away in the app switcher, iOS stops this until you open the app again."
      >
        <Row title="Background attendance" right={<Ionicons name="checkmark-circle" size={22} color={c.green} />} chevron={false} />
      </Group>
    );
  }
  if (!BackgroundAttendance || !status) return null;
  const native = BackgroundAttendance;

  const steps = [
    {
      key: 'notifications',
      done: status.notifications,
      title: 'Notifications',
      text: 'Shows while attendance is being recorded.',
      allow: async () => {
        if (!(await requestNotificationPermission())) native.openAppSettings();
        refresh();
      },
    },
    {
      key: 'alarms',
      done: status.exactAlarms,
      title: 'Alarms & reminders',
      text: 'Wakes PRUVISION when your class starts.',
      allow: () => native.openExactAlarmSettings(),
    },
    {
      key: 'battery',
      done: status.batteryUnrestricted,
      title: 'Unrestricted battery use',
      text: 'Lets it record with the phone in your pocket. It listens only during your sessions.',
      allow: () => native.requestBatteryUnrestricted(),
    },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (onlyWhenIncomplete && left === 0) return null;

  return (
    <Group
      header={left > 0 ? `Attendance in your pocket · ${left} ${left === 1 ? 'step' : 'steps'} left` : 'Attendance in your pocket'}
      footer="Android stops apps in the background. With these on, PRUVISION records attendance during class even if you never open it."
    >
      {steps.map((s) => (
        <Row
          key={s.key}
          title={s.title}
          subtitle={s.text}
          chevron={false}
          right={
            s.done ? (
              <Ionicons name="checkmark-circle" size={22} color={c.green} accessibilityLabel="On" />
            ) : (
              <Pressable onPress={() => void s.allow()} accessibilityRole="button" hitSlop={8}>
                <Text style={{ color: c.blue, fontSize: 16, fontWeight: '600' }}>Allow</Text>
              </Pressable>
            )
          }
        />
      ))}
    </Group>
  );
}

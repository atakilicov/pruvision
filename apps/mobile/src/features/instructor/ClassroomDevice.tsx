// I10: the Physical Master in the session's room, for its instructor. Shows
// whether it works and offers the fixes an instructor can do from the
// lectern: make it flash to find it, send the schedule again, restart it.
// When it cannot broadcast during the lecture, the instructor's phone can take
// over (Mobile Master) with the same windows.

import { router } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { useState } from 'react';

import { Badge, Button, Group, Hint, Row, TileIcon, layout, useColors, type Tone } from '@/components/ui';
import { useNow } from '@/features/student/progress';
import { describeError } from '@/lib/api/problem';
import { useClassroomDevice, type ClassroomDevice as Device, type ClassSession } from '@/lib/api/queries';
import { time } from '@/lib/format';

import { useDeviceCommand } from './commands';

const STATES: Record<string, { label: string; tone: Tone }> = {
  PROVISIONING: { label: 'Setting up', tone: 'orange' },
  CONNECTING: { label: 'Connecting', tone: 'orange' },
  CONFIG_SYNC: { label: 'Syncing', tone: 'orange' },
  READY: { label: 'Ready', tone: 'green' },
  BROADCASTING: { label: 'Broadcasting', tone: 'green' },
  OFFLINE_OPERATION: { label: 'Offline, still broadcasting', tone: 'orange' },
  SAFE_HOLD: { label: 'Safe Hold', tone: 'red' },
};

/** The server takes commands from 30 minutes before the lecture until its end. */
const COMMANDS_BEFORE_START_MS = 30 * 60_000;

/** The device cannot produce valid evidence now. */
export function deviceFailing(device: Device): boolean {
  return !device.online || device.state === 'SAFE_HOLD' || device.state === 'PROVISIONING';
}

function status(device: Device): { label: string; tone: Tone } {
  if (!device.online) return { label: 'Not reporting', tone: 'red' };
  return STATES[device.state] ?? { label: device.state, tone: 'gray' };
}

export function ClassroomDevice({
  session,
  onUsePhone,
}: {
  session: ClassSession;
  /** Switches the running session to the Mobile Master. */
  onUsePhone: () => void;
}) {
  const c = useColors();
  const query = useClassroomDevice(session.id, true);
  const send = useDeviceCommand(session.id);
  const [busy, setBusy] = useState<string | null>(null);
  const running = session.state === 'ACTIVE' || session.state === 'PAUSED';
  const physical = session.masterType === 'PHYSICAL';
  // The room's device also serves other courses: commands only around this lecture.
  const now = useNow(30_000);
  const near =
    running ||
    (now >= Date.parse(session.startsAt) - COMMANDS_BEFORE_START_MS && now <= Date.parse(session.endsAt));

  const run = async (command: 'resync' | 'reboot' | 'identify', done: string) => {
    setBusy(command);
    try {
      await send(command);
      Alert.alert('Sent to the device', done);
    } catch (e) {
      Alert.alert('The device did not get it', describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const restart = () =>
    Alert.alert(
      'Restart the device?',
      'It is off the air for about half a minute and then continues with the same windows. Evidence already received stays.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restart',
          style: 'destructive',
          onPress: () => void run('reboot', 'The device restarts now and is back in about 30 seconds.'),
        },
      ],
    );

  if (query.isPending) return null;
  if (query.isError) {
    return (
      <Group header="Classroom device">
        <Row title="Could not check the device" subtitle={describeError(query.error)} />
      </Group>
    );
  }

  const device = query.data;
  if (!device) {
    return (
      <Group
        header="Classroom device"
        footer={physical ? 'Students can still check in if you use your phone as the beacon.' : undefined}
      >
        <Row
          title={`No device in ${session.roomName}`}
          lead={<TileIcon name="radio-outline" tone="gray" />}
        />
        {physical && running ? (
          <Row title="Use my phone instead" lead={<TileIcon name="phone-portrait-outline" tone="indigo" />} onPress={onUsePhone} />
        ) : null}
      </Group>
    );
  }

  const st = status(device);
  const failing = deviceFailing(device);
  return (
    <>
      {physical && running && failing ? (
        <>
          <Hint
            icon="warning-outline"
            tone="red"
            text={
              device.online
                ? 'The classroom device has no reliable time and does not broadcast (Safe Hold). Send the schedule again or restart it, or use your phone.'
                : 'The classroom device is not reporting, so students may not be able to check in. Use your phone or show the QR code.'
            }
          />
          <View style={layout.buttons}>
            <Button title="Use my phone instead" icon="phone-portrait-outline" onPress={onUsePhone} />
          </View>
        </>
      ) : null}
      <Group
        header="Classroom device"
        footer={[
          device.lastSeenAt
            ? `Last report ${time(device.lastSeenAt)}${device.firmwareVersion ? ` · firmware ${device.firmwareVersion}` : ''}.`
            : 'The device has not reported yet.',
          near ? null : 'You can control it from 30 minutes before the lecture.',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Row
          title="Physical Master"
          subtitle={`${device.serialNumber} · ${device.roomName ?? session.roomName}`}
          lead={<TileIcon name="radio-outline" tone={failing ? 'red' : 'blue'} />}
          right={<Badge label={st.label} tone={st.tone} />}
        />
        <Row
          title="Find the device"
          subtitle="Its screen flashes for 30 seconds"
          lead={<TileIcon name="flashlight-outline" tone="orange" />}
          disabled={!near || !device.online || busy !== null}
          onPress={() => void run('identify', 'Its screen flashes for 30 seconds.')}
        />
        {device.online ? null : (
          <Row
            title="Set up Wi-Fi"
            subtitle="If its screen shows “No Wi-Fi” and a code"
            lead={<TileIcon name="wifi-outline" tone="blue" />}
            onPress={() => router.push('/device-setup')}
          />
        )}
        <Row
          title="Send schedule again"
          subtitle="Fixes a missing or old lecture plan"
          lead={<TileIcon name="sync-outline" tone="blue" />}
          disabled={!near || busy !== null}
          onPress={() => void run('resync', 'The device gets its schedule, settings and time again.')}
        />
        <Row
          title={<Text style={{ color: c.red, fontSize: 17 }}>Restart device</Text>}
          lead={<TileIcon name="power-outline" tone="red" />}
          disabled={!near || !device.online || busy !== null}
          onPress={restart}
        />
      </Group>
    </>
  );
}

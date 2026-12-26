// I02: everything about one session (UC-06, UC-07): start it, change the
// mode or the room (also during the lecture), allow additional evidence,
// see the class list and the classroom device, pause, end or cancel.
// Cancelling is the only destructive action and is kept apart.

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';

import {
  Badge,
  Button,
  DetailHeader,
  Group,
  Note,
  PickerSheet,
  QueryView,
  ReasonSheet,
  Row,
  Screen,
  layout,
  useColors,
} from '@/components/ui';
import { MASTER, SESSION_STATE } from '@/features/attendance/labels';
import { ClassroomDevice } from '@/features/instructor/ClassroomDevice';
import { useSessionCommands } from '@/features/instructor/commands';
import { QrPanel } from '@/features/instructor/QrPanel';
import { RoomSheet } from '@/features/instructor/RoomSheet';
import { canBroadcast, isRunning, tally } from '@/features/instructor/rules';
import { SessionSummary } from '@/features/instructor/SessionSummary';
import { describeError } from '@/lib/api/problem';
import {
  useCoursePolicy,
  useLive,
  useMe,
  useSession,
  useSessionRecords,
  type ClassSession,
  type Room,
} from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { timeRange } from '@/lib/format';

// Shown again (tab chosen, a detail closed): what is stale is read again.
const ON_FOCUS = [['session'], ['review-queue']] as const;

export default function SessionControl() {
  useRefreshOnFocus(ON_FOCUS);
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useSession(id, 10_000);
  return (
    <QueryView query={query}>
      {(session) =>
        session.state === 'ENDED' ? (
          <SessionSummary session={session} />
        ) : (
          <Control session={session} refetch={() => void query.refetch()} refreshing={query.isRefetching} />
        )
      }
    </QueryView>
  );
}

function Control({ session, refetch, refreshing }: { session: ClassSession; refetch: () => void; refreshing: boolean }) {
  const c = useColors();
  const me = useMe();
  const commands = useSessionCommands(session);
  const policy = useCoursePolicy(session.state === 'SCHEDULED' ? session.courseId : undefined);
  const running = isRunning(session);
  const live = useLive(session.id, running);
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await fn();
      return true;
    } catch (e) {
      Alert.alert('Could not update the session', describeError(e));
      refetch();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const scheduled = session.state === 'SCHEDULED';
  const rules = session.policy ?? policy.data?.rules;
  const mayBroadcast = canBroadcast(session, me.data?.userId);
  const state = SESSION_STATE[session.state];

  const start = () =>
    act('start', async () => {
      const started = await commands.start(session.masterType);
      if (started.masterType === 'MOBILE') router.push(`/broadcast/${started.id}`);
    });

  // During the lecture both changes take over the remaining windows; ask first.
  const changeMode = (masterType: ClassSession['masterType']) => {
    if (masterType === session.masterType) return;
    const apply = () =>
      void act('mode', async () => {
        const updated = await commands.update({ masterType });
        if (updated.masterType === 'MOBILE' && updated.state !== 'SCHEDULED') router.push(`/broadcast/${updated.id}`);
      });
    if (scheduled) return apply();
    Alert.alert(
      masterType === 'MOBILE' ? 'Broadcast from your phone?' : 'Back to the classroom device?',
      masterType === 'MOBILE'
        ? 'Your phone takes over the remaining windows. Evidence already received keeps counting. Keep PRUVISION open.'
        : `The device in ${session.roomName} takes over the remaining windows. You can close the broadcaster then.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: masterType === 'MOBILE' ? 'Use my phone' : 'Use the device', onPress: apply },
      ],
    );
  };

  const moveTo = (room: Room) => {
    setMoving(false);
    const apply = () => void act('room', () => commands.update({ roomId: room.id }));
    if (scheduled) return apply();
    Alert.alert(
      `Move to ${room.name}?`,
      session.masterType === 'PHYSICAL'
        ? `The device in ${room.name} takes over the remaining windows. Students are told about the new room.`
        : 'Students are told about the new room. Your phone keeps broadcasting.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move', onPress: apply },
      ],
    );
  };

  const end = () =>
    Alert.alert('End session?', 'Windows that have not started are dropped. Records are evaluated right away.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End session',
        style: 'destructive',
        onPress: () =>
          void act('end', async () => {
            await commands.end();
            router.replace(`/sessions/summary/${session.id}`);
          }),
      },
    ]);

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <DetailHeader
        overline={`${session.courseCode} · Room ${session.roomName}`}
        title={session.courseTitle}
        meta={
          <>
            <Badge label={state.label} tone={state.tone} />
            <Text style={{ color: c.secondary, fontSize: 14 }}>
              {timeRange(session.startsAt, session.endsAt)}
              {live.data ? ` · ${live.data.enrolled} enrolled` : ''}
            </Text>
          </>
        }
      />

      {session.state === 'CANCELLED' ? (
        <Note icon="close-circle-outline" text={`Cancelled.${session.cancelReason ? ` ${session.cancelReason}` : ''}`} />
      ) : null}

      {running && live.data ? (
        <Group header="Verification windows" footer="Students with valid evidence in each window, updated every few seconds.">
          {live.data.windows.map((w) => (
            <Row
              key={w.index}
              title={`Window ${w.index}`}
              subtitle={timeRange(w.startsAt, w.endsAt)}
              right={`${w.studentsWithEvidence} recorded`}
            />
          ))}
        </Group>
      ) : null}

      {session.state !== 'CANCELLED' ? (
        <Group header="Session">
          <Row
            title="Attendance mode"
            right={MASTER[session.masterType].label}
            onPress={busy === null ? () => setPicking(true) : undefined}
          />
          <Row title="Room" right={session.roomName} onPress={busy === null ? () => setMoving(true) : undefined} />
          <Row
            title="Allow additional evidence"
            subtitle="QR code on your screen"
            right={
              <Switch
                value={session.additionalEvidenceEnabled}
                disabled={busy !== null || (rules ? !rules.additionalEvidenceAllowed : false)}
                onValueChange={(on) => void act('qr', () => commands.update({ additionalEvidenceEnabled: on }))}
                accessibilityLabel="Allow additional evidence"
              />
            }
          />
          {running ? <StudentsRow sessionId={session.id} enrolled={live.data?.enrolled} /> : null}
        </Group>
      ) : null}

      {session.state !== 'CANCELLED' ? (
        <ClassroomDevice session={session} onUsePhone={() => changeMode('MOBILE')} />
      ) : null}

      {rules ? (
        <Group header={session.policy ? 'Policy snapshot' : 'Policy'} footer={session.policy ? 'Fixed when the session started.' : 'Fixed when the session starts.'}>
          <Row title="Windows" right={`${rules.windowCount} · ${rules.requiredCount} required`} />
          <Row title="Tolerance" right={`${rules.toleranceMinutes} min`} />
        </Group>
      ) : null}

      {/* A paused session has no current window, so no code either. */}
      {session.state === 'ACTIVE' && session.additionalEvidenceEnabled ? (
        showQr ? (
          <QrPanel sessionId={session.id} />
        ) : (
          <View style={layout.buttons}>
            <Button title="Show QR code" kind="tinted" icon="qr-code-outline" onPress={() => setShowQr(true)} />
          </View>
        )
      ) : null}

      <View style={layout.buttons}>
        {scheduled ? (
          <Button title="Start session" icon="radio-outline" busy={busy === 'start'} onPress={() => void start()} />
        ) : null}
        {mayBroadcast ? (
          <Button title="Open broadcaster" icon="radio-outline" onPress={() => router.push(`/broadcast/${session.id}`)} />
        ) : null}
        {session.state === 'ACTIVE' ? (
          <Button title="Pause" kind="tinted" icon="pause" busy={busy === 'pause'} onPress={() => void act('pause', commands.pause)} />
        ) : null}
        {session.state === 'PAUSED' ? (
          <Button title="Resume" kind="tinted" icon="play" busy={busy === 'resume'} onPress={() => void act('resume', commands.resume)} />
        ) : null}
        {running ? <Button title="End session" kind="tintedRed" icon="stop" busy={busy === 'end'} onPress={end} /> : null}
        {scheduled ? (
          <Button title="Cancel session" kind="plain" onPress={() => setCancelling(true)} style={{ marginTop: 18 }} />
        ) : null}
      </View>

      <PickerSheet
        visible={picking}
        title="Attendance mode"
        value={session.masterType}
        options={[
          { value: 'PHYSICAL', label: 'Physical Master', detail: 'The classroom device broadcasts.' },
          { value: 'MOBILE', label: 'Mobile Master', detail: 'Your phone broadcasts; keep the app open.' },
        ]}
        onCancel={() => setPicking(false)}
        onPick={(masterType) => {
          setPicking(false);
          changeMode(masterType);
        }}
      />
      <RoomSheet visible={moving} current={session.roomName} onCancel={() => setMoving(false)} onPick={moveTo} />
      <ReasonSheet
        visible={cancelling}
        title="Cancel session"
        message="Students are told that the session is cancelled. This cannot be undone."
        confirmLabel="Cancel session"
        destructive
        onCancel={() => setCancelling(false)}
        onConfirm={async (reason) => {
          // Not cancelled: the sheet stays open with the reason that was typed.
          if (!(await act('cancel', () => commands.cancel(reason)))) return false;
          setCancelling(false);
        }}
      />
    </Screen>
  );
}

/**
 * During the lecture every record is still pending (they are evaluated at the
 * end), so the count comes from the class list: students recorded in at least
 * one window, or marked by hand.
 */
function StudentsRow({ sessionId, enrolled }: { sessionId: string; enrolled: number | undefined }) {
  const records = useSessionRecords(sessionId, () => true);
  const list = records.data;
  return (
    <Row
      title="Students"
      subtitle="Who checked in · mark present or absent"
      right={list ? `${tally(list, true).present}/${enrolled ?? list.length}` : undefined}
      onPress={() => router.push(`/sessions/students/${sessionId}`)}
    />
  );
}

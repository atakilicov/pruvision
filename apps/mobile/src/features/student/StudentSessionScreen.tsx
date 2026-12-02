// S03: one session, window by window (UC-03, UC-04). The record stays
// Pending until the session ends; missing windows go to the instructor.

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import {
  Badge,
  Button,
  DetailHeader,
  Group,
  LivePill,
  Note,
  QueryView,
  Row,
  Screen,
  layout,
  useColors,
} from '@/components/ui';
import { useSession, type ClassSession } from '@/lib/api/queries';
import { collector } from '@/lib/evidence/collector';
import { useCollector } from '@/lib/evidence/hooks';
import type { WindowView } from '@/lib/evidence/matching';
import { timeRange, time } from '@/lib/format';

import { MASTER, RECORD_STATUS, SESSION_STATE, sourceLabel } from '../attendance/labels';
import { BluetoothHint } from './BluetoothHint';
import { useSessionProgress } from './progress';

export function StudentSessionScreen({ id }: { id: string }) {
  const query = useSession(id, 15_000);
  return (
    <QueryView query={query}>
      {(session) => <Detail session={session} onRefresh={() => void query.refetch()} refreshing={query.isRefetching} />}
    </QueryView>
  );
}

function Detail({ session, onRefresh, refreshing }: { session: ClassSession; onRefresh: () => void; refreshing: boolean }) {
  const { record, windows, refetch } = useSessionProgress(session);
  const live = session.state === 'ACTIVE' || session.state === 'PAUSED';
  const status = record
    ? RECORD_STATUS[record.status]
    : session.state === 'SCHEDULED' || session.state === 'CANCELLED'
      ? SESSION_STATE[session.state]
      : RECORD_STATUS.PENDING;

  return (
    <Screen
      onRefresh={() => {
        collector.refresh();
        onRefresh();
        void refetch();
      }}
      refreshing={refreshing}
    >
      <DetailHeader
        overline={`${session.courseCode} · Room ${session.roomName}`}
        title={session.courseTitle}
        meta={
          <>
            <Badge label={status.label} tone={status.tone} />
            <MetaText text={`${timeRange(session.startsAt, session.endsAt)} · ${MASTER[session.masterType].label}`} />
          </>
        }
      />

      {session.state === 'CANCELLED' ? (
        <Note icon="close-circle-outline" text={`This session was cancelled.${session.cancelReason ? ` ${session.cancelReason}` : ''}`} />
      ) : null}

      {live ? <BluetoothHint /> : null}

      {windows.length > 0 ? (
        <Group header="Verification windows">
          {windows.map((w) => (
            <Row
              key={w.index}
              title={`Window ${w.index}`}
              subtitle={w.state === 'ok' && w.source ? `${timeRange(w.startsAt, w.endsAt)} · ${sourceLabel(w.source)}` : timeRange(w.startsAt, w.endsAt)}
              right={<WindowStatus w={w} />}
            />
          ))}
        </Group>
      ) : session.state === 'SCHEDULED' ? (
        <Group header="Verification windows" footer="The windows are planned when the session starts.">
          <Row title="Not started yet" right={<MetaText text={timeRange(session.startsAt, session.endsAt)} />} />
        </Group>
      ) : null}

      {session.policy ? (
        <Group header="Policy" footer="Missing windows never mark you absent; your instructor reviews them.">
          <Row
            title="Required"
            right={<MetaText text={`${session.policy.requiredCount} of ${session.policy.windowCount} windows`} />}
          />
        </Group>
      ) : null}

      {session.additionalEvidenceEnabled && session.state === 'ACTIVE' ? (
        <View style={layout.buttons}>
          <Button title="Add evidence" kind="tinted" icon="qr-code-outline" onPress={() => router.push(`/evidence/${session.id}`)} />
        </View>
      ) : null}
    </Screen>
  );
}

function WindowStatus({ w }: { w: WindowView }) {
  const c = useColors();
  const scanning = useCollector().scanning;
  switch (w.state) {
    case 'ok':
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Ionicons name="checkmark" size={15} color={c.green} />
          <Text style={{ color: c.green, fontSize: 14, fontWeight: '500' }}>{w.recordedAt ? time(w.recordedAt) : 'Recorded'}</Text>
        </View>
      );
    case 'sending':
      return <MetaText text="Sending…" color={c.orange} />;
    case 'live':
      return scanning ? <LivePill label="Listening" small /> : <MetaText text="Not listening" color={c.orange} />;
    case 'next':
      return <MetaText text="Upcoming" />;
    default:
      return <MetaText text="No evidence" />;
  }
}

function MetaText({ text, color }: { text: string; color?: string }) {
  const c = useColors();
  return <Text style={{ color: color ?? c.secondary, fontSize: 14 }}>{text}</Text>;
}

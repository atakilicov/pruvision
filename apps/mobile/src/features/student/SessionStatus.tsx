// Has my attendance been taken? One symbol per class in a list; the words are
// the accessibility label and the windows behind it are on the session
// screen (S03).

import { Ionicons } from '@expo/vector-icons';

import { LivePill, useColors, type IconName } from '@/components/ui';
import type { AttendanceRecord, ClassSession } from '@/lib/api/queries';

import { RECORD_STATUS } from '../attendance/labels';

export function sessionStatusLabel(session: ClassSession, record?: AttendanceRecord): string | null {
  if (session.state === 'CANCELLED') return 'Cancelled';
  if (session.state === 'PAUSED') return 'Paused';
  if (session.state === 'ACTIVE') return 'Live';
  if (record && session.state === 'ENDED') return RECORD_STATUS[record.status].long;
  if (session.state === 'ENDED') return 'Ended';
  return null;
}

export function SessionStatus({ session, record }: { session: ClassSession; record?: AttendanceRecord }) {
  const c = useColors();
  if (session.state === 'ACTIVE') return <LivePill small />;
  let icon: IconName | null = null;
  let color = c.gray;
  if (session.state === 'CANCELLED') [icon, color] = ['close-circle', c.red];
  else if (session.state === 'PAUSED') [icon, color] = ['pause-circle', c.orange];
  else if (record && session.state === 'ENDED') {
    const s = record.status;
    if (s === 'VERIFIED' || s === 'MANUALLY_APPROVED') [icon, color] = ['checkmark-circle', c.green];
    else if (s === 'REVIEW_REQUIRED') [icon, color] = ['time', c.orange];
    else if (s === 'REJECTED') [icon, color] = ['close-circle', c.red];
    else icon = 'ellipsis-horizontal-circle';
  } else if (session.state === 'ENDED') icon = 'ellipsis-horizontal-circle';
  return icon ? <Ionicons name={icon} size={22} color={color} /> : null;
}

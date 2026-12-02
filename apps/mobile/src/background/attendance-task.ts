// Headless task run by the Android foreground service (AttendanceService) that
// an alarm starts at each session: the phone records attendance from a pocket,
// with the app never opened that day. It ends when the session is over and
// the queue is sent; the service then stops.

import { session } from '@/lib/auth/session';
import { cancelWakeUps, nextBeat } from '@/lib/evidence/background';
import { collector } from '@/lib/evidence/collector';

export const ATTENDANCE_TASK = 'PruvisionAttendance';

type TaskData = { reason?: 'session' | 'refresh'; until?: number };

export async function attendanceTask(data: TaskData) {
  await session.ensureRestored();
  const { phase, mode, userId } = session.getState();
  if (phase !== 'signedIn' || mode !== 'STUDENT' || !userId) {
    cancelWakeUps();
    return;
  }
  await collector.acquire('background', userId);
  try {
    // Also re-plans the alarms, which keeps the chain going day after day.
    await collector.reloadSchedule();
    if (data.reason === 'refresh') return;
    const deadline = Math.max(data.until ?? 0, Date.now()) + 15 * 60_000;
    // Waits on the service's beat: JS timers stop with the screen off.
    while (Date.now() < deadline && (collector.isRecordingTime() || collector.getState().pending > 0)) {
      await nextBeat();
    }
    await collector.flush(true);
  } finally {
    await collector.release('background');
  }
}

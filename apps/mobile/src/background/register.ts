import { AppRegistry, Platform } from 'react-native';

import { session } from '@/lib/auth/session';
import { collector } from '@/lib/evidence/collector';

import { ATTENDANCE_TASK, attendanceTask } from './attendance-task';

// Android: an alarm starts a foreground service that runs this task headless.
AppRegistry.registerHeadlessTask(ATTENDANCE_TASK, () => attendanceTask);

// iOS has no such service. When iOS relaunches the app in the background for
// a Bluetooth match (state restoration), no screen mounts the student layout,
// so evidence capture is held here for as long as a student is signed in.
if (Platform.OS === 'ios') {
  const keep = () => {
    const { phase, mode, userId } = session.getState();
    if (phase === 'loading') return;
    if (phase === 'signedIn' && mode === 'STUDENT' && userId) void collector.acquire('background', userId);
    else void collector.release('background');
  };
  session.subscribe(keep);
  void session.ensureRestored().then(keep);
}

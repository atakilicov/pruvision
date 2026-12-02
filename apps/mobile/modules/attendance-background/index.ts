import { NativeModule, requireOptionalNativeModule } from 'expo';

/** What the phone allows; all three are needed for attendance with the app closed. */
export type BackgroundStatus = {
  exactAlarms: boolean;
  batteryUnrestricted: boolean;
  notifications: boolean;
  running: boolean;
  scheduled: number;
};

/** A session to wake up for; `endsAt` includes the tolerance after the end (ms since epoch). */
export type PlannedSession = { id: string; title: string; startsAt: number; endsAt: number };

declare class BackgroundAttendance extends NativeModule<{ onTick: (event: { at: number }) => void }> {
  getStatus(): BackgroundStatus;
  scheduleSessions(sessions: PlannedSession[]): void;
  clearSessions(): void;
  /** Returns false when Android refused to start it from the background. */
  startService(title: string, until: number): boolean;
  stopService(): void;
  openExactAlarmSettings(): void;
  requestBatteryUnrestricted(): void;
  openAppSettings(): void;
}

/** Android only (foreground service + alarms); `null` on iOS. */
export default requireOptionalNativeModule<BackgroundAttendance>('BackgroundAttendance');

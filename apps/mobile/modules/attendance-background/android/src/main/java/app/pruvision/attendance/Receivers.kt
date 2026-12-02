package app.pruvision.attendance

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Session start and daily refresh alarms (SessionAlarms). */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_SESSION, ACTION_WATCHDOG -> AttendanceService.start(
        context,
        AttendanceService.REASON_SESSION,
        intent.getStringExtra(AttendanceService.EXTRA_TITLE),
        intent.getLongExtra(AttendanceService.EXTRA_UNTIL, 0L),
      )
      ACTION_REFRESH -> {
        SessionAlarms.reschedule(context)
        AttendanceService.start(context, AttendanceService.REASON_REFRESH, null, 0L)
      }
    }
  }

  companion object {
    const val ACTION_SESSION = "app.pruvision.attendance.SESSION"
    const val ACTION_REFRESH = "app.pruvision.attendance.REFRESH"
    const val ACTION_WATCHDOG = "app.pruvision.attendance.WATCHDOG"
  }
}

/** Alarms do not survive a reboot, an update or a clock change; set them again. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    SessionAlarms.reschedule(context)
    SessionAlarms.inProgress(context)?.let {
      AttendanceService.start(context, AttendanceService.REASON_SESSION, it.title, it.endsAt)
    }
  }
}

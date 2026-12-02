package app.pruvision.attendance

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class SessionRecord : Record {
  @Field val id: String = ""
  @Field val title: String = ""
  @Field val startsAt: Double = 0.0
  @Field val endsAt: Double = 0.0
}

class BackgroundAttendanceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BackgroundAttendance")

    /** Every 5 s while the service runs: drives the collector when JS timers stand still. */
    Events("onTick")

    OnCreate {
      AttendanceService.heartbeat = { sendEvent("onTick", mapOf("at" to System.currentTimeMillis().toDouble())) }
    }

    OnDestroy {
      AttendanceService.heartbeat = null
    }

    /** What the phone allows; all three are needed for attendance with the app closed. */
    Function("getStatus") {
      val power = context.getSystemService(PowerManager::class.java)
      mapOf(
        "exactAlarms" to SessionAlarms.canExact(context),
        "batteryUnrestricted" to power.isIgnoringBatteryOptimizations(context.packageName),
        "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
        "running" to AttendanceService.running,
        "scheduled" to SessionAlarms.load(context).count { it.endsAt > System.currentTimeMillis() },
      )
    }

    Function("scheduleSessions") { sessions: List<SessionRecord> ->
      SessionAlarms.save(
        context,
        sessions.map { PlannedSession(it.id, it.title, it.startsAt.toLong(), it.endsAt.toLong()) },
      )
      SessionAlarms.reschedule(context)
    }

    Function("clearSessions") {
      SessionAlarms.clear(context)
      AttendanceService.stop(context)
    }

    Function("startService") { title: String, until: Double ->
      AttendanceService.start(context, AttendanceService.REASON_SESSION, title, until.toLong())
    }

    Function("stopService") {
      AttendanceService.stop(context)
    }

    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        open(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
      }
    }

    /** The system dialog "Let app always run in background?". */
    Function("requestBatteryUnrestricted") {
      open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")))
    }

    Function("openAppSettings") {
      open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
    }
  }

  private fun open(intent: Intent) {
    val activity = appContext.currentActivity
    if (activity != null) {
      activity.startActivity(intent)
    } else {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}

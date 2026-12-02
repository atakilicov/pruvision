package app.pruvision.attendance

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** A session of the student's schedule; `endsAt` already includes the tolerance after the end. */
data class PlannedSession(val id: String, val title: String, val startsAt: Long, val endsAt: Long)

/**
 * Wakes the app at the start of each session, even when it was never opened that
 * day. An exact alarm may start a foreground service from the background
 * (Android 12+ exemption), which then runs the evidence collector headless.
 */
object SessionAlarms {
  /** Scanning starts shortly before the lecture: a Physical Master starts on its own clock. */
  const val LEAD_MS = 2 * 60_000L
  private const val MAX_ALARMS = 40
  private const val REFRESH_REQUEST = 9_000
  private const val WATCHDOG_REQUEST = 9_001

  /**
   * Samsung kills even a foreground service under memory pressure and may wait
   * half an hour to restart it. While a session runs, this alarm restarts it
   * within a few minutes (or does nothing if it is still running).
   */
  const val WATCHDOG_MS = 3 * 60_000L
  private const val PREFS = "pv_attendance"
  private const val KEY_SESSIONS = "sessions"
  private const val KEY_ALARMS = "alarm_count"

  fun save(context: Context, sessions: List<PlannedSession>) {
    val array = JSONArray()
    sessions.forEach {
      array.put(JSONObject().put("id", it.id).put("title", it.title).put("startsAt", it.startsAt).put("endsAt", it.endsAt))
    }
    prefs(context).edit().putString(KEY_SESSIONS, array.toString()).apply()
  }

  fun load(context: Context): List<PlannedSession> {
    val text = prefs(context).getString(KEY_SESSIONS, null) ?: return emptyList()
    val array = runCatching { JSONArray(text) }.getOrNull() ?: return emptyList()
    return (0 until array.length()).map {
      val o = array.getJSONObject(it)
      PlannedSession(o.getString("id"), o.getString("title"), o.getLong("startsAt"), o.getLong("endsAt"))
    }
  }

  fun clear(context: Context) {
    save(context, emptyList())
    reschedule(context)
  }

  /** The session the phone should be recording now, if any. */
  fun inProgress(context: Context, now: Long = System.currentTimeMillis()): PlannedSession? =
    load(context).firstOrNull { now >= it.startsAt - LEAD_MS && now < it.endsAt }

  fun canExact(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms(context).canScheduleExactAlarms()

  /**
   * Replaces all alarms: one per upcoming session start, plus a daily refresh that
   * reloads the schedule so the chain of alarms continues over weekends and holidays.
   * Sessions already in progress get no alarm; whoever calls this starts the service.
   */
  fun reschedule(context: Context) {
    val am = alarms(context)
    val prefs = prefs(context)
    for (i in 0 until prefs.getInt(KEY_ALARMS, 0)) am.cancel(sessionIntent(context, i, null))

    val now = System.currentTimeMillis()
    val upcoming = load(context)
      .filter { it.startsAt - LEAD_MS > now }
      .sortedBy { it.startsAt }
      .take(MAX_ALARMS)
    upcoming.forEachIndexed { i, s -> set(context, s.startsAt - LEAD_MS, sessionIntent(context, i, s)) }
    prefs.edit().putInt(KEY_ALARMS, upcoming.size).apply()
    set(context, nextRefresh(now), refreshIntent(context))
  }

  fun armWatchdog(context: Context, title: String?, until: Long) {
    val at = System.currentTimeMillis() + WATCHDOG_MS
    if (at >= until) {
      cancelWatchdog(context)
      return
    }
    set(context, at, watchdogIntent(context, title, until))
  }

  fun cancelWatchdog(context: Context) {
    alarms(context).cancel(watchdogIntent(context, null, 0L))
  }

  private fun watchdogIntent(context: Context, title: String?, until: Long): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(AlarmReceiver.ACTION_WATCHDOG)
      .putExtra(AttendanceService.EXTRA_TITLE, title)
      .putExtra(AttendanceService.EXTRA_UNTIL, until)
    return PendingIntent.getBroadcast(context, WATCHDOG_REQUEST, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun set(context: Context, at: Long, intent: PendingIntent) {
    val am = alarms(context)
    if (canExact(context)) {
      am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    } else {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }
  }

  /** 05:30 tomorrow (or today if still ahead). */
  private fun nextRefresh(now: Long): Long {
    val c = Calendar.getInstance().apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, 5)
      set(Calendar.MINUTE, 30)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    if (c.timeInMillis <= now) c.add(Calendar.DAY_OF_YEAR, 1)
    return c.timeInMillis
  }

  private fun sessionIntent(context: Context, index: Int, session: PlannedSession?): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java).setAction(AlarmReceiver.ACTION_SESSION)
    if (session != null) {
      intent.putExtra(AttendanceService.EXTRA_TITLE, session.title)
      intent.putExtra(AttendanceService.EXTRA_UNTIL, session.endsAt)
    }
    return PendingIntent.getBroadcast(context, index, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun refreshIntent(context: Context): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java).setAction(AlarmReceiver.ACTION_REFRESH)
    return PendingIntent.getBroadcast(context, REFRESH_REQUEST, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}

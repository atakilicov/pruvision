package app.pruvision.attendance

import android.app.ForegroundServiceStartNotAllowedException
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Foreground service (type connectedDevice) that keeps the app alive during a
 * session and runs the JS evidence collector headless ("PruvisionAttendance",
 * registered in index.ts). Without it Android freezes the app in the
 * background within seconds and nothing is recorded until the screen is opened.
 * The JS task ends when no session is in progress; the service then stops.
 */
class AttendanceService : HeadlessJsTaskService() {
  private var taskRunning = false
  private val handler = Handler(Looper.getMainLooper())

  // JS timers advance on display frames, which stop with the screen off. The
  // collector therefore steps on this beat, kept alive by the task's wake lock.
  private val beat = object : Runnable {
    override fun run() {
      heartbeat?.invoke()
      handler.postDelayed(this, BEAT_MS)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val reason = intent?.getStringExtra(EXTRA_REASON) ?: REASON_SESSION
    val title = intent?.getStringExtra(EXTRA_TITLE)
    promote(title, reason)
    if (reason == REASON_SESSION) {
      SessionAlarms.armWatchdog(this, title, intent?.getLongExtra(EXTRA_UNTIL, 0L) ?: 0L)
    }
    if (!running) handler.postDelayed(beat, BEAT_MS)
    running = true
    if (taskRunning) return START_NOT_STICKY // the running task already covers this start
    taskRunning = true
    return super.onStartCommand(intent, flags, startId)
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val reason = intent?.getStringExtra(EXTRA_REASON) ?: REASON_SESSION
    val until = intent?.getLongExtra(EXTRA_UNTIL, 0L) ?: 0L
    val now = System.currentTimeMillis()
    // A safety net only: the JS task normally finishes when the session is over.
    val timeout = if (reason == REASON_REFRESH) 2 * 60_000L else ((until - now) + 15 * 60_000L).coerceIn(10 * 60_000L, 6 * 3_600_000L)
    val data = Arguments.createMap().apply {
      putString("reason", reason)
      putDouble("until", until.toDouble())
    }
    return HeadlessJsTaskConfig(TASK, data, timeout, true)
  }

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    taskRunning = false
    super.onHeadlessJsTaskFinish(taskId)
  }

  override fun onDestroy() {
    // A normal end: the session is over. (A killed process never gets here,
    // so its watchdog alarm stays and brings the service back.)
    SessionAlarms.cancelWatchdog(this)
    handler.removeCallbacks(beat)
    running = false
    super.onDestroy()
  }

  private fun promote(title: String?, reason: String) {
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL, "Attendance in class", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shown while PRUVISION records attendance during a session."
        setShowBadge(false)
      },
    )
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_stat_pruvision)
      .setContentTitle(if (reason == REASON_REFRESH) "Updating your schedule" else "Recording attendance")
      .setContentText(title ?: "PRUVISION listens for the classroom signal during the session.")
      .setOngoing(true)
      .setSilent(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setContentIntent(open)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  companion object {
    const val TASK = "PruvisionAttendance"
    const val EXTRA_REASON = "reason"
    const val EXTRA_TITLE = "title"
    const val EXTRA_UNTIL = "until"
    const val REASON_SESSION = "session"
    const val REASON_REFRESH = "refresh"
    private const val CHANNEL = "attendance"
    private const val NOTIFICATION_ID = 4902
    private const val TAG = "PruvisionAttendance"
    private const val BEAT_MS = 5_000L

    /** Set by BackgroundAttendanceModule; sends `onTick` to JS. */
    @Volatile
    var heartbeat: (() -> Unit)? = null

    @Volatile
    var running = false
      private set

    /** Returns false when Android refused to start it (see the background-start exemptions). */
    fun start(context: Context, reason: String, title: String?, until: Long): Boolean {
      val intent = Intent(context, AttendanceService::class.java)
        .putExtra(EXTRA_REASON, reason)
        .putExtra(EXTRA_TITLE, title)
        .putExtra(EXTRA_UNTIL, until)
      return try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (e: Exception) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && e is ForegroundServiceStartNotAllowedException) {
          Log.w(TAG, "Not allowed to start from the background", e)
          false
        } else {
          throw e
        }
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, AttendanceService::class.java))
    }
  }
}

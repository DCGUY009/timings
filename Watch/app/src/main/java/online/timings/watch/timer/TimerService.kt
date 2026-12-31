package online.timings.watch.timer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.launch
import online.timings.watch.R
import online.timings.watch.TimingsApp
import online.timings.watch.data.StepFormat
import online.timings.watch.ui.MainActivity

/** Keeps the routine going when the app is not on screen, and shows it on the watch face. */
class TimerService : Service() {
    private val scope = MainScope()
    private var watching: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val runner = (application as TimingsApp).runner
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Running routine", NotificationManager.IMPORTANCE_LOW))
        // Android insists on this for every start, even if the routine is already over.
        ServiceCompat.startForeground(this, ID, notification(runner.state.value), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)

        watching?.cancel()
        watching = scope.launch {
            runner.state
                .distinctUntilChangedBy { it?.run { listOf(phase, snap.stepIdx, snap.set, snap.resting, snap.isPlaying, routine.id) } }
                .collect { run ->
                    if (run == null || run.phase == Phase.Finished) {
                        ServiceCompat.stopForeground(this@TimerService, ServiceCompat.STOP_FOREGROUND_REMOVE)
                        stopSelf()
                    } else {
                        getSystemService(NotificationManager::class.java).notify(ID, notification(run))
                    }
                }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() = scope.cancel()

    private fun notification(run: RunState?): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val builder = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_logo)
            .setContentTitle(run?.routine?.name ?: getString(R.string.app_name))
            .setContentText(run?.step?.name)
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
        if (run != null) {
            OngoingActivity.Builder(this, ID, builder)
                .setStaticIcon(R.drawable.ic_logo)
                .setTouchIntent(open)
                .setStatus(status(run))
                .build()
                .apply(this)
        }
        return builder.build()
    }

    /** "3:20 Cat stretch". The system counts the time down by itself. */
    private fun status(run: RunState): Status {
        val name = Status.TextPart(run.step.name)
        if (run.phase == Phase.Countdown || run.step.format == StepFormat.Voice) return Status.forPart(name)
        val now = SystemClock.elapsedRealtime()
        val endsAt = now + (run.step.remainingSeconds(run.snap) * 1000).toLong()
        val time = if (run.snap.isPlaying) Status.TimerPart(endsAt) else Status.TimerPart(endsAt, now)
        return Status.Builder().addTemplate("#time# #name#").addPart("time", time).addPart("name", name).build()
    }

    companion object {
        private const val ID = 1
        private const val CHANNEL = "routine"

        fun start(context: Context) = ContextCompat.startForegroundService(context, Intent(context, TimerService::class.java))
    }
}

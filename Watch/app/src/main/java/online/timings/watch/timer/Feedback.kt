package online.timings.watch.timer

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Build
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import online.timings.watch.data.Cue
import online.timings.watch.data.Settings

/** What the person feels and hears. Vibration always; chimes unless switched off or the watch is on silent. */
class Feedback(context: Context, private val settings: Settings) {
    private val vibrator = context.getSystemService(Vibrator::class.java)
    private val audio = context.getSystemService(AudioManager::class.java)
    private val chimes = Chimes()
    private var lastCueAt = 0L

    fun stepDone(cue: Cue) {
        lastCueAt = SystemClock.elapsedRealtime()
        when (cue) {
            Cue.Single -> { vibrate(0, 400); chime(Chimes.Sound.Single) }
            Cue.Double -> { vibrate(0, 300, 150, 300); chime(Chimes.Sound.Double) }
            Cue.Silent -> vibrate(0, 200)
        }
    }

    fun rep(newSet: Boolean) {
        // A step or set that has just ended already said so; do not cut that short.
        if (SystemClock.elapsedRealtime() - lastCueAt < 700) return
        if (newSet) {
            vibrate(0, 120, 80, 120)
            chime(Chimes.Sound.NewSet)
        } else {
            vibrate(0, 45)
            chime(Chimes.Sound.Beep)
        }
    }

    fun countdown() = vibrate(0, 30)

    fun finished() {
        vibrate(0, 400, 150, 400, 150, 700)
        chime(Chimes.Sound.Double)
    }

    fun release() = chimes.release()

    private fun chime(sound: Chimes.Sound) {
        if (settings.values.value.chimes && audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) chimes.play(sound)
    }

    /** Pauses and pulses in turn, in milliseconds. Sent as an alarm, or the system drops it while the screen is off. */
    private fun vibrate(vararg pattern: Long) {
        val effect = VibrationEffect.createWaveform(pattern, IntArray(pattern.size) { if (it % 2 == 0) 0 else 255 }, -1)
        if (Build.VERSION.SDK_INT >= 33) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        }
    }
}

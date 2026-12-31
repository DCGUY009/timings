package online.timings.watch.timer

import android.media.AudioAttributes
import android.media.MediaPlayer
import java.io.File

/** Plays the recording of one voice step, over and over. */
class VoicePlayer {
    private var player: MediaPlayer? = null
    private var stepId: String? = null

    /**
     * Starts the step's recording, or carries on after a pause. [onLoopEnd]
     * says whether to play it once more. Returns false if it cannot be played.
     */
    fun play(id: String, file: File, onLoopEnd: () -> Boolean, onError: () -> Unit): Boolean {
        player?.takeIf { stepId == id }?.let {
            it.start()
            return true
        }
        stop()
        val p = MediaPlayer()
        return try {
            p.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            p.setDataSource(file.path)
            p.setOnCompletionListener { if (onLoopEnd() && player === p) p.start() }
            p.setOnErrorListener { _, _, _ ->
                if (player === p) {
                    stop()
                    onError()
                }
                true
            }
            p.prepare()
            p.start()
            player = p
            stepId = id
            true
        } catch (_: Exception) {
            p.release()
            false
        }
    }

    fun pause() {
        player?.takeIf { it.isPlaying }?.pause()
    }

    fun stop() {
        player?.release()
        player = null
        stepId = null
    }
}

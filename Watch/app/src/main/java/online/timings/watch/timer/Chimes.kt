package online.timings.watch.timer

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** The website's sounds (Frontend/src/utils/AudioSynthesizer.ts), worked out once and kept. */
class Chimes {
    enum class Sound { Single, Double, Beep, NewSet }

    private val tracks = mutableMapOf<Sound, AudioTrack>()

    fun play(sound: Sound) {
        // Sound is a bonus: a watch without a speaker still vibrates.
        runCatching {
            val track = tracks[sound]
            if (track == null) {
                tracks[sound] = load(samples(sound)).also { it.play() }
            } else {
                track.stop()
                track.reloadStaticData()
                track.play()
            }
        }
    }

    fun release() {
        tracks.values.forEach { it.release() }
        tracks.clear()
    }

    private fun load(samples: ShortArray): AudioTrack = AudioTrack.Builder()
        .setAudioAttributes(attributes)
        .setAudioFormat(
            AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(RATE)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build(),
        )
        .setTransferMode(AudioTrack.MODE_STATIC)
        .setBufferSizeInBytes(samples.size * 2)
        .build()
        .also { it.write(samples, 0, samples.size) }

    private fun samples(sound: Sound): ShortArray = when (sound) {
        Sound.Single -> mix(2.6, listOf(Bell(0.0, 880.0)))
        Sound.Double -> mix(2.9, listOf(Bell(0.0, 880.0), Bell(0.3, 987.77)))
        Sound.Beep -> mix(0.1, listOf(Bell(0.0, 800.0, attack = 0.005, decay = 0.08, overtone = 0.0)))
        Sound.NewSet -> mix(0.2, listOf(Bell(0.0, 1000.0, attack = 0.005, decay = 0.15, overtone = 0.0)))
    }

    private class Bell(val at: Double, val hz: Double, val attack: Double = 0.05, val decay: Double = 2.5, val overtone: Double = 0.7) {
        fun level(time: Double): Double {
            val t = time - at
            if (t < 0 || t > decay) return 0.0
            val volume = if (t < attack) t / attack else 0.0003.pow((t - attack) / (decay - attack))
            val wave = sin(2 * PI * hz * t) + overtone * sin(4 * PI * hz * t)
            return volume * wave / (1 + overtone)
        }
    }

    private fun mix(seconds: Double, bells: List<Bell>) = ShortArray((seconds * RATE).toInt()) { i ->
        val level = bells.sumOf { it.level(i.toDouble() / RATE) } * 0.6
        (min(1.0, maxOf(-1.0, level)) * Short.MAX_VALUE).toInt().toShort()
    }

    companion object {
        private const val RATE = 22_050

        val attributes: AudioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
    }
}

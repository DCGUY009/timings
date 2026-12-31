package online.timings.watch.timer

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import online.timings.watch.data.Repository
import online.timings.watch.data.Routine
import online.timings.watch.data.Settings
import online.timings.watch.data.Step
import online.timings.watch.data.StepFormat
import java.io.File
import kotlin.math.roundToInt
import kotlin.math.roundToLong

enum class Phase { Countdown, Running, Finished }

data class RunState(
    val routine: Routine,
    val phase: Phase,
    /** Seconds until the first step, while in [Phase.Countdown] */
    val countdown: Int = 0,
    val snap: TimerSnapshot = TimerSnapshot(),
    /** A voice step with nothing to play: the person says when it is done */
    val selfPaced: Boolean = false,
    /** Set once finished: false when signed out or when every step was skipped */
    val saved: Boolean = false,
) {
    val step: Step get() = routine.steps[snap.stepIdx.coerceIn(routine.steps.indices)]
    val next: Step? get() = routine.steps.getOrNull(snap.stepIdx + 1)
    val minutes get() = maxOf(1, (snap.activeMs / 60_000.0).roundToInt())
    /** Sessions under a minute are not saved, as on the website */
    val canSaveEarly get() = snap.activeMs >= 60_000
}

/**
 * Runs one routine at a time, whether or not the app is on screen.
 * [TimerService] keeps the process alive meanwhile. Main thread only.
 */
class RoutineRunner(private val context: Context, private val settings: Settings, private val repository: Repository) {
    private val scope = MainScope()
    private val feedback = Feedback(context, settings)
    private val voice = VoicePlayer()
    private val wakeLock = context.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "timings:routine")
        .apply { setReferenceCounted(false) }

    private val _state = MutableStateFlow<RunState?>(null)
    /** Null when no routine is running */
    val state = _state.asStateFlow()

    private var timer: RoutineTimer? = null
    private var recordings: Map<String, File> = emptyMap()
    private var countdownEndsAt = 0L
    private var ticker: Job? = null

    /** The seconds are only counted out while somebody can see them. */
    var onScreen = false
        set(value) {
            field = value
            if (_state.value?.phase != Phase.Finished) keepTicking()
        }

    /** Brings [state] up to date when nobody is counting the seconds. */
    fun refresh() {
        if (_state.value?.phase == Phase.Running) publish()
    }

    private fun now() = SystemClock.elapsedRealtime()

    private val events = object : TimerEvents {
        override fun onCue(step: Step) = feedback.stepDone(step.cue)
        override fun onRep(rep: Int, newSet: Boolean) = feedback.rep(newSet)
        override fun onFinish() = feedback.finished()
    }

    // ---- controls ---------------------------------------------------------------

    fun start(routine: Routine, recordings: Map<String, File>) {
        if (routine.steps.isEmpty()) return
        end()
        this.recordings = recordings
        timer = RoutineTimer(routine.steps, events)
        val seconds = settings.values.value.countdown
        _state.value = RunState(routine, Phase.Countdown, countdown = seconds)
        TimerService.start(context)
        if (seconds == 0) return begin()
        countdownEndsAt = now() + seconds * 1000
        wakeLock.acquire(seconds * 1000 + MINUTE)
        feedback.countdown()
        keepTicking()
    }

    /** The countdown is over, or the person does not want to wait for it. */
    fun begin() {
        val run = _state.value?.takeIf { it.phase == Phase.Countdown } ?: return
        _state.value = run.copy(phase = Phase.Running)
        timer?.play(now())
        changed()
    }

    fun toggle() = act { if (it.snapshot(now()).isPlaying) it.pause(now()) else it.play(now()) }

    fun next() = act { it.next(now()) }

    fun back() = act {
        voice.stop() // from the top
        it.back(now())
    }

    fun voiceStepDone() = act { it.voiceStepDone(now()) }

    fun saveAndEnd() {
        val run = _state.value ?: return
        if (run.phase == Phase.Running && run.canSaveEarly) {
            repository.completeSession(run.routine, run.minutes, completionPercent(run.routine.steps, run.snap).coerceIn(1, 99))
        }
        end()
    }

    /** Stops and forgets the routine. Also closes the summary of a finished one. */
    fun end() {
        stop()
        feedback.release()
        timer = null
        _state.value = null
    }

    // ---- running -------------------------------------------------------------------

    private fun act(change: (RoutineTimer) -> Unit) {
        val timer = timer?.takeIf { _state.value?.phase == Phase.Running } ?: return
        change(timer)
        changed()
    }

    /** Call after anything other than time passing within a phase. */
    private fun changed() {
        val timer = timer ?: return
        if (timer.snapshot(now()).isFinished) return finish()
        playVoice(timer)
        publish()
        holdAwake()
        keepTicking()
    }

    private fun publish() {
        val timer = timer ?: return
        val step = timer.currentStep
        _state.value = _state.value?.copy(
            snap = timer.snapshot(now()),
            selfPaced = step?.format == StepFormat.Voice && step.id !in recordings,
        )
    }

    private fun finish() {
        val timer = timer ?: return
        stop()
        val run = (_state.value ?: return).copy(phase = Phase.Finished, snap = timer.snapshot(now()), selfPaced = false)
        val percent = completionPercent(run.routine.steps, run.snap)
        val saved = percent > 0 && repository.completeSession(run.routine, run.minutes, percent)
        _state.value = run.copy(saved = saved)
    }

    private fun stop() {
        ticker?.cancel()
        voice.stop()
        if (wakeLock.isHeld) wakeLock.release()
    }

    private fun playVoice(timer: RoutineTimer) {
        val step = timer.currentStep
        val file = step?.let { recordings[it.id] }
        if (step?.format != StepFormat.Voice || file == null) return voice.stop()
        if (!timer.snapshot(now()).isPlaying) return voice.pause()
        val giveUp = { recordings = recordings - step.id } // the person paces this step instead
        val playing = voice.play(
            step.id,
            file,
            onLoopEnd = { timer.voiceLoopEnded(now()).also { changed() } },
            onError = { giveUp(); changed() },
        )
        if (!playing) giveUp()
    }

    /** Keeps the processor on just long enough for what comes next, so a step can never be late. */
    private fun holdAwake() {
        val run = _state.value ?: return
        val waitsForPerson = !run.snap.isPlaying || run.selfPaced
        if (waitsForPerson) {
            if (wakeLock.isHeld) wakeLock.release()
        } else {
            wakeLock.acquire((run.step.remainingSeconds(run.snap) * 1000).roundToLong() + 5 * MINUTE)
        }
    }

    private fun keepTicking() {
        ticker?.cancel()
        ticker = scope.launch {
            while (true) {
                val wait = if (_state.value?.phase == Phase.Countdown) tickCountdown() else tickTimer()
                delay(wait ?: break)
            }
        }
    }

    /** These two return how long to wait before the next look, or null if there is nothing to wait for. */
    private fun tickCountdown(): Long? {
        val run = _state.value ?: return null
        val left = countdownEndsAt - now()
        if (left <= 0) {
            begin() // starts a ticker of its own
            return null
        }
        val seconds = ((left + 999) / 1000).toInt()
        if (seconds != run.countdown) {
            feedback.countdown()
            _state.value = run.copy(countdown = seconds)
        }
        return untilNextSecond(left)
    }

    private fun tickTimer(): Long? {
        val timer = timer ?: return null
        val before = _state.value?.snap ?: return null
        timer.tick(now())
        val snap = timer.snapshot(now())
        if (snap.stepIdx != before.stepIdx || snap.isFinished) {
            changed()
            return null
        }
        publish()
        val timed = timer.currentStep?.format != StepFormat.Voice
        return when {
            !snap.isPlaying || !timed -> null
            onScreen -> untilNextSecond(snap.remainingMs)
            else -> maxOf(1, snap.remainingMs)
        }
    }

    private fun untilNextSecond(leftMs: Long) = if (leftMs % 1000 == 0L) 1000 else leftMs % 1000

    private companion object {
        const val MINUTE = 60_000L
    }
}

package online.timings.watch.timer

import online.timings.watch.data.Step
import online.timings.watch.data.StepFormat
import kotlin.math.roundToLong

data class TimerSnapshot(
    val stepIdx: Int = 0,
    val set: Int = 1,
    /** Rep number, or loop number for voice steps */
    val rep: Int = 1,
    /** Between two sets of a reps step */
    val resting: Boolean = false,
    /** Left in the current timed phase */
    val remainingMs: Long = 0,
    /** Length of the current timed phase; 0 for voice steps */
    val phaseMs: Long = 0,
    /** 0..1 of the current phase (or of the loops, for voice steps) */
    val progress: Float = 0f,
    val isPlaying: Boolean = false,
    val isFinished: Boolean = false,
    /** Time spent playing so far */
    val activeMs: Long = 0,
    /** Steps left early, minus any the person went back to and finished */
    val skipped: Int = 0,
    val completed: Int = 0,
) {
    /** Whole seconds left in the current timed phase */
    val timeLeft get() = ((remainingMs + 999) / 1000).toInt()
}

interface TimerEvents {
    /** A step, or a set of a reps step, was completed */
    fun onCue(step: Step) {}
    /** A rep began. `newSet` is true for the first rep of sets 2 and up */
    fun onRep(rep: Int, newSet: Boolean) {}
    fun onFinish() {}
}

/**
 * The same timer as the website (Frontend/src/timer/RoutineTimer.ts).
 *
 * Every timed phase has a deadline. [tick] may be called at any rate, and late:
 * it moves through every phase whose deadline has passed, so the routine never
 * drifts. Times are milliseconds from a clock that never jumps.
 */
class RoutineTimer(private val steps: List<Step>, private val events: TimerEvents = object : TimerEvents {}) {
    private var stepIdx = 0
    private var set = 1
    private var rep = 1
    private var resting = false
    private var phaseMs = 0L
    private var remainingMs = 0L
    private var endsAt: Long? = null
    private var playing = false
    private var finished = false
    private var activeMs = 0L
    private val skipped = mutableSetOf<Int>()
    /** [activeMs] when the current step began, or was restarted */
    private var stepStartedMs = 0L
    private var playingSince: Long? = null
    /** The first rep of a step is announced when playback actually starts */
    private var repToAnnounce = false

    init {
        enterStep(0)
    }

    val currentStep: Step? get() = steps.getOrNull(stepIdx)

    private val isTimed get() = currentStep.let { it != null && it.format != StepFormat.Voice }

    private fun enterStep(idx: Int) {
        stepIdx = idx
        set = 1
        rep = 1
        resting = false
        val step = currentStep
        phaseMs = when (step?.format) {
            null, StepFormat.Voice -> 0
            StepFormat.Reps -> millis(step.paceSeconds)
            StepFormat.Duration -> millis(step.duration)
        }
        repToAnnounce = step?.format == StepFormat.Reps
        remainingMs = phaseMs
        endsAt = null
    }

    private fun beginPhase(startAt: Long) {
        remainingMs = phaseMs
        endsAt = if (playing && isTimed) startAt + phaseMs else null
    }

    private fun announceRep() {
        if (!playing || !repToAnnounce) return
        repToAnnounce = false
        events.onRep(rep, set > 1)
    }

    private fun goToStep(idx: Int, at: Long) {
        accumulate(at)
        stepStartedMs = activeMs
        if (idx >= steps.size) return finish(at)
        enterStep(idx)
        beginPhase(at)
        announceRep()
    }

    private fun finish(at: Long) {
        playing = false
        accumulate(at)
        finished = true
        endsAt = null
        remainingMs = 0
        events.onFinish()
    }

    private fun accumulate(now: Long) {
        val since = playingSince ?: return
        activeMs += maxOf(0, now - since)
        playingSince = if (playing) now else null
    }

    /** The current timed phase ended at [at]; move on to the next one. */
    private fun completePhase(at: Long) {
        val step = currentStep ?: return finish(at)
        if (step.format != StepFormat.Reps) return completeStep(at)

        if (!resting) {
            if (rep < step.repCount) {
                rep += 1
                beginPhase(at)
                events.onRep(rep, false)
                return
            }
            if (set >= step.setCount) return completeStep(at)
            events.onCue(step)
            val restMs = millis(step.duration)
            if (restMs > 0) {
                resting = true
                phaseMs = restMs
                beginPhase(at)
                return
            }
        }
        // The rest is over, or there is none: next set
        set += 1
        rep = 1
        resting = false
        phaseMs = millis(step.paceSeconds)
        beginPhase(at)
        events.onRep(1, true)
    }

    private fun completeStep(at: Long) {
        currentStep?.let(events::onCue)
        skipped -= stepIdx
        goToStep(stepIdx + 1, at)
    }

    fun tick(now: Long) {
        while (playing) {
            val end = endsAt ?: return
            if (now < end) return
            completePhase(end)
        }
    }

    fun play(now: Long) {
        if (playing || finished || steps.isEmpty()) return
        playing = true
        playingSince = now
        if (isTimed) endsAt = now + remainingMs
        announceRep()
        tick(now) // a phase of no length ends at once
    }

    fun pause(now: Long) {
        tick(now)
        if (!playing) return
        accumulate(now)
        endsAt?.let { remainingMs = maxOf(0, it - now) }
        endsAt = null
        playing = false
        playingSince = null
    }

    /** Skip to the next step. */
    fun next(now: Long) {
        if (finished) return
        skipped += stepIdx
        goToStep(stepIdx + 1, now)
    }

    /** Restart the step, or go to the one before if this one has only just begun. */
    fun back(now: Long) {
        tick(now)
        if (finished) return
        accumulate(now)
        val justBegan = activeMs - stepStartedMs < BACK_WINDOW_MS
        goToStep(if (justBegan && stepIdx > 0) stepIdx - 1 else stepIdx, now)
    }

    /** One loop of a voice step ended. Returns true if it should play again. */
    fun voiceLoopEnded(now: Long): Boolean {
        val step = currentStep
        if (!playing || step?.format != StepFormat.Voice) return false
        if (rep < step.repCount) {
            rep += 1
            return true
        }
        completeStep(now)
        return false
    }

    /** The person says they are done with a voice step that has nothing to play. */
    fun voiceStepDone(now: Long) {
        if (playing && currentStep?.format == StepFormat.Voice) completeStep(now)
    }

    fun snapshot(now: Long): TimerSnapshot {
        val step = currentStep
        val remaining = endsAt?.let { maxOf(0, it - now) } ?: remainingMs
        val progress = when {
            finished -> 1f
            step?.format == StepFormat.Voice -> (rep - 1f) / step.repCount
            phaseMs > 0 -> (phaseMs - remaining).toFloat() / phaseMs
            else -> 0f
        }
        return TimerSnapshot(
            stepIdx = stepIdx,
            set = set,
            rep = rep,
            resting = resting,
            remainingMs = remaining,
            phaseMs = phaseMs,
            progress = progress.coerceIn(0f, 1f),
            isPlaying = playing,
            isFinished = finished,
            activeMs = activeMs + (playingSince?.let { maxOf(0, now - it) } ?: 0),
            skipped = skipped.size,
            completed = (0 until if (finished) steps.size else stepIdx).count { it !in skipped },
        )
    }

    private companion object {
        /** Like a music player: "back" this early in a step means the step before it. */
        const val BACK_WINDOW_MS = 2_000L

        fun millis(seconds: Double) = maxOf(0, (seconds * 1000).roundToLong())
    }
}

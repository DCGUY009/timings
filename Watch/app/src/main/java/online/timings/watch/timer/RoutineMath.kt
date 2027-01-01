package online.timings.watch.timer

import online.timings.watch.data.Routine
import online.timings.watch.data.Step
import online.timings.watch.data.StepFormat
import java.util.Locale
import kotlin.math.roundToInt

/** The same sums as Frontend/src/utils/routineMath.ts and format.ts. */

private val Step.loopSeconds get() = if (duration > 0) duration else 3.0

/** Estimated seconds a step takes. */
fun Step.estimateSeconds(): Double = when (format) {
    StepFormat.Reps -> setCount * repCount * paceSeconds + (setCount - 1) * duration
    StepFormat.Voice -> repCount * loopSeconds
    StepFormat.Duration -> duration
}

fun Routine.estimateSeconds(): Double = steps.sumOf { it.estimateSeconds() }

/** Seconds left in the step being played. */
fun Step.remainingSeconds(at: TimerSnapshot): Double {
    val phase = at.remainingMs / 1000.0
    val setsAfter = setCount - at.set
    val setSeconds = repCount * paceSeconds
    return when (format) {
        StepFormat.Voice -> (repCount - at.rep + 1) * loopSeconds
        StepFormat.Reps ->
            if (at.resting) phase + setsAfter * setSeconds + maxOf(0, setsAfter - 1) * duration
            else phase + (repCount - at.rep) * paceSeconds + setsAfter * (setSeconds + duration)
        StepFormat.Duration -> phase
    }
}

/** How much of the routine was really done, 0 to 100. Skipped steps do not count; the current one counts in part. */
fun completionPercent(steps: List<Step>, at: TimerSnapshot): Int {
    val step = steps.getOrNull(at.stepIdx)
    val partial = if (at.isFinished || step == null) 0.0 else 1 - step.remainingSeconds(at) / maxOf(1.0, step.estimateSeconds())
    return ((at.completed + partial.coerceIn(0.0, 1.0)) / maxOf(1, steps.size) * 100).roundToInt()
}

/** 0:45, 2:00, 1:05:00 */
fun formatClock(seconds: Int): String {
    val total = maxOf(0, seconds)
    val (h, m, s) = Triple(total / 3600, total % 3600 / 60, total % 60)
    fun pad(n: Int) = n.toString().padStart(2, '0')
    return if (h > 0) "$h:${pad(m)}:${pad(s)}" else "$m:${pad(s)}"
}

/** 45 sec, 29 min, 1 hr 25 min */
fun formatDuration(seconds: Double): String =
    if (seconds < 60) "${maxOf(0, seconds.roundToInt())} sec" else formatMinutes((seconds / 60).roundToInt())

fun formatMinutes(minutes: Int): String {
    val (h, m) = minutes / 60 to minutes % 60
    return if (h == 0) "$m min" else if (m == 0) "$h hr" else "$h hr $m min"
}

/** For narrow places: 45 min, 1.4 hr, 120 hr */
fun formatHours(minutes: Int): String = when {
    minutes < 60 -> "$minutes min"
    minutes >= 6000 -> "%,d hr".format(Locale.US, minutes / 60)
    else -> "%.1f".format(Locale.US, minutes / 60.0).removeSuffix(".0") + " hr"
}

fun plural(n: Int, word: String) = "$n $word${if (n == 1) "" else "s"}"

/** What a step asks for: 2:00, 3 × 10 reps, 21 loops */
fun Step.summary(): String = when (format) {
    StepFormat.Reps -> plural(repCount, "rep").let { if (setCount > 1) "$setCount × $it" else it }
    StepFormat.Voice -> plural(repCount, "loop")
    StepFormat.Duration -> formatClock(duration.roundToInt())
}

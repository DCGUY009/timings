package online.timings.watch

import online.timings.watch.data.Step
import online.timings.watch.data.StepFormat
import online.timings.watch.timer.RoutineTimer
import online.timings.watch.timer.TimerEvents
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of Frontend/src/__tests__/RoutineTimer.test.ts, so both timers behave the same. */
class RoutineTimerTest {
    private class Log : TimerEvents {
        var cues = 0
        var finishes = 0
        val reps = mutableListOf<Pair<Int, Boolean>>()
        override fun onCue(step: Step) { cues++ }
        override fun onRep(rep: Int, newSet: Boolean) { reps += rep to newSet }
        override fun onFinish() { finishes++ }
    }

    private fun timed(seconds: Int) = Step(id = "s", name = "step", duration = seconds.toDouble())
    private fun reps(sets: Int, reps: Int, pace: Double, rest: Int) =
        Step(id = "r", name = "reps", format = StepFormat.Reps, sets = sets, reps = reps, repPace = pace, duration = rest.toDouble())
    private fun voice(loops: Int) = Step(id = "v", name = "voice", format = StepFormat.Voice, reps = loops)

    @Test fun `counts down and moves on with one cue`() {
        val log = Log()
        val t = RoutineTimer(listOf(timed(10), timed(5)), log)
        t.play(0)
        t.tick(3_500)
        t.snapshot(3_500).run { assertEquals(0, stepIdx); assertEquals(7, timeLeft); assertTrue(isPlaying) }
        t.tick(10_000)
        assertEquals(1, log.cues)
        t.snapshot(10_000).run { assertEquals(1, stepIdx); assertEquals(5, timeLeft) }
    }

    @Test fun `catches up after a long gap without drifting`() {
        val log = Log()
        val t = RoutineTimer(listOf(timed(10), timed(10), timed(10)), log)
        t.play(0)
        t.tick(25_000)
        t.snapshot(25_000).run { assertEquals(2, stepIdx); assertEquals(5, timeLeft) }
        assertEquals(2, log.cues)
        t.tick(47_000) // late: the time after the end does not count
        assertEquals(1, log.finishes)
        t.snapshot(47_000).run { assertTrue(isFinished); assertFalse(isPlaying); assertEquals(30_000, activeMs) }
    }

    @Test fun `pauses and resumes keeping the remaining time`() {
        val t = RoutineTimer(listOf(timed(60)))
        t.play(0)
        t.pause(20_000)
        t.snapshot(500_000).run { assertEquals(40, timeLeft); assertFalse(isPlaying) }
        t.play(500_000)
        t.tick(530_000)
        t.snapshot(530_000).run { assertEquals(10, timeLeft); assertEquals(50_000, activeMs) }
    }

    @Test fun `runs reps with rest between sets, announcing each rep once`() {
        val log = Log()
        val t = RoutineTimer(listOf(reps(sets = 2, reps = 3, pace = 2.0, rest = 5), timed(10)), log)
        assertTrue(log.reps.isEmpty())
        t.play(0)
        t.tick(2_000)
        t.tick(4_000)
        assertEquals(listOf(1 to false, 2 to false, 3 to false), log.reps)
        t.tick(6_000)
        t.snapshot(6_000).run { assertTrue(resting); assertEquals(1, set); assertEquals(5, timeLeft) }
        assertEquals(1, log.cues)
        t.tick(11_000)
        assertEquals(1 to true, log.reps.last())
        t.snapshot(11_000).run { assertFalse(resting); assertEquals(2, set); assertEquals(1, rep) }
        t.tick(17_000)
        assertEquals(1, t.snapshot(17_000).stepIdx)
        assertEquals(6, log.reps.size)
    }

    @Test fun `goes straight to the next set when there is no rest`() {
        val log = Log()
        val t = RoutineTimer(listOf(reps(sets = 2, reps = 2, pace = 1.0, rest = 0), timed(10)), log)
        t.play(0)
        t.tick(2_000)
        t.snapshot(2_000).run { assertEquals(2, set); assertEquals(1, rep); assertFalse(resting); assertEquals(1, timeLeft) }
        t.tick(4_000)
        assertEquals(1, t.snapshot(4_000).stepIdx)
        assertEquals(2, log.cues)
    }

    @Test fun `voice steps are never timed`() {
        val t = RoutineTimer(listOf(voice(2), timed(10)))
        t.play(0)
        t.tick(999_999)
        t.snapshot(999_999).run { assertEquals(0, stepIdx); assertEquals(1, rep) }
        assertTrue(t.voiceLoopEnded(1_000))
        assertEquals(2, t.snapshot(1_000).rep)
        assertFalse(t.voiceLoopEnded(2_000))
        assertEquals(1, t.snapshot(2_000).stepIdx)
    }

    @Test fun `a voice step without a recording is done when the person says so`() {
        val log = Log()
        val t = RoutineTimer(listOf(voice(21), timed(10)), log)
        t.play(0)
        t.voiceStepDone(90_000)
        t.snapshot(90_000).run { assertEquals(1, stepIdx); assertEquals(1, completed); assertEquals(0, skipped); assertEquals(10, timeLeft) }
        t.voiceStepDone(91_000) // does nothing on other steps
        assertEquals(1, t.snapshot(91_000).stepIdx)
        assertEquals(1, log.cues)
    }

    @Test fun `counts skipped steps but not completed ones`() {
        val t = RoutineTimer(listOf(timed(5), timed(5), timed(5)))
        t.play(0)
        t.tick(5_000)
        t.next(6_000)
        t.tick(11_000)
        t.snapshot(11_000).run { assertTrue(isFinished); assertEquals(1, skipped); assertEquals(2, completed) }
    }

    @Test fun `goes back to the step before only right at the start of a step`() {
        val t = RoutineTimer(listOf(timed(30), timed(30)))
        t.play(0)
        t.tick(30_000)
        t.back(40_000)
        t.snapshot(40_000).run { assertEquals(1, stepIdx); assertEquals(30, timeLeft); assertTrue(isPlaying) }
        t.back(41_000)
        assertEquals(0, t.snapshot(41_000).stepIdx)
        t.back(41_500)
        t.snapshot(41_500).run { assertEquals(0, stepIdx); assertEquals(30, timeLeft) }
    }

    @Test fun `a skipped step counts once the person goes back and finishes it`() {
        val t = RoutineTimer(listOf(timed(5), timed(5)))
        t.play(0)
        t.next(1_000)
        t.back(1_500)
        t.tick(6_500)
        t.snapshot(6_500).run { assertEquals(1, stepIdx); assertEquals(0, skipped); assertEquals(1, completed) }
    }

    @Test fun `stays paused when skipping or going back while paused`() {
        val t = RoutineTimer(listOf(timed(30), timed(20)))
        t.play(0)
        t.pause(10_000)
        t.back(60_000)
        t.snapshot(60_000).run { assertEquals(30, timeLeft); assertFalse(isPlaying) }
        t.next(61_000)
        t.snapshot(61_000).run { assertEquals(1, stepIdx); assertEquals(20, timeLeft); assertFalse(isPlaying) }
    }
}

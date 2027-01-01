package online.timings.watch

import kotlinx.serialization.json.Json
import online.timings.watch.data.DayRun
import online.timings.watch.data.PastSession
import online.timings.watch.data.Routine
import online.timings.watch.data.Secret
import online.timings.watch.data.Step
import online.timings.watch.data.StepFormat
import online.timings.watch.data.Totals
import online.timings.watch.data.allRoutines
import online.timings.watch.data.formatDay
import online.timings.watch.data.practiceDays
import online.timings.watch.data.progress
import online.timings.watch.data.recentFirst
import online.timings.watch.data.sessionDisplayTime
import online.timings.watch.data.streak
import online.timings.watch.data.totalsOf
import online.timings.watch.timer.RoutineTimer
import online.timings.watch.timer.completionPercent
import online.timings.watch.timer.estimateSeconds
import online.timings.watch.timer.formatClock
import online.timings.watch.timer.formatDuration
import online.timings.watch.timer.formatHours
import online.timings.watch.timer.remainingSeconds
import online.timings.watch.timer.summary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

class LogicTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val builtIn = json.decodeFromString<List<Routine>>(File("src/main/assets/routines.json").readText())
    private val zone = ZoneId.of("Asia/Kolkata")
    private val today = LocalDate.of(2026, 6, 10)

    @Test fun `counts consecutive days ending today or yesterday`() {
        fun on(vararg days: Int) = days.map { LocalDate.of(2026, 6, it) }.toSet()
        assertEquals(3, streak(on(10, 9, 8, 6), today))
        assertEquals(2, streak(on(9, 8), today))
        assertEquals(0, streak(on(7), today))
        assertEquals(0, streak(emptySet(), today))
    }

    @Test fun `days are local, and long streaks include sessions that were not sent`() {
        // 20:00 UTC on the 9th is already the 10th in India; Postgres writes offsets as +00:00
        assertEquals(setOf(today), practiceDays(listOf("2026-06-09T20:00:00.123456+00:00", "nonsense"), null, zone))
        val days = practiceDays(listOf("2026-06-10T03:00:00Z"), DayRun("2026-05-01", "2026-06-09"), zone)
        assertEquals(41, streak(days, today))
    }

    private fun session(id: String, name: String, at: String, minutes: Int) = PastSession(id, name, at, minutes)

    @Test fun `adds up the week, with the sessions still waiting to be sent`() {
        // The 10th is a Wednesday
        val synced = listOf(
            session("b", "Focus", "2026-06-09T05:00:00+00:00", 20),
            session("a", "Kriya", "2026-06-08T05:00:00+00:00", 30),
            session("old", "Focus", "2026-06-07T05:00:00+00:00", 99), // Sunday: last week
        )
        // 20:00 UTC on the 9th is the 10th in India
        val waiting = listOf(session("c", "Kriya", "2026-06-09T20:00:00Z", 5))
        val days = practiceDays((synced + waiting).map { it.createdAt!! }, null, zone)
        val p = progress(synced, Totals(sessions = 50, minutes = 900, bestStreak = 3), waiting, days, today, zone)

        assertEquals(listOf(30, 20, 5, 0, 0, 0, 0), p.week.map { it.minutes })
        assertEquals("Wednesday", p.week.single { it.isToday }.name)
        assertEquals(55, p.weekMinutes)
        assertEquals(listOf(51, 905), listOf(p.sessions, p.minutes))
        assertEquals(listOf(4, 4), listOf(p.streakDays, p.bestStreak)) // today's session beats the old best
        assertEquals(listOf("c", "b", "a", "old"), p.recent.map { it.id })
        assertEquals(Totals(3, 149, bestStreak = 3), totalsOf(synced, zone))
    }

    @Test fun `puts the routine done last first`() {
        fun named(name: String) = Routine(id = name, name = name, steps = emptyList())
        val sessions = listOf("C", "B", "C", "Deleted").map { session(it, it, "2026-06-09T05:00:00Z", 1) }
        assertEquals(listOf("C", "B", "A", "D"), recentFirst(listOf("A", "B", "C", "D").map(::named), sessions).map { it.name })
    }

    @Test fun `names days like the website`() {
        assertEquals(
            listOf("Today", "Yesterday", "Thursday", "Jun 3"),
            listOf(10, 9, 4, 3).map { formatDay(LocalDate.of(2026, 6, it), today) },
        )
    }

    @Test fun `writes session times like the website`() {
        assertEquals("Jun 2, 2026 • 9:00 AM", sessionDisplayTime(ZonedDateTime.of(2026, 6, 2, 9, 0, 0, 0, zone)))
    }

    @Test fun `makes the challenge the server and Supabase expect`() {
        // SHA-256, base64url without padding, worked out with Python
        assertEquals("OjcDO4SvKY2Y9f66BmjopR4CGQ5OfgnX8Ifnck0NRmE", Secret.challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1b6yXyb_-S8XWm5tY"))
        assertEquals(43, Secret().verifier.length)
    }

    @Test fun `formats lengths`() {
        assertEquals(listOf("0:45", "2:00", "1:05:00"), listOf(45, 120, 3900).map(::formatClock))
        assertEquals(listOf("45 sec", "30 min", "1 hr 25 min", "1 hr"), listOf(45.0, 1770.0, 5100.0, 3600.0).map(::formatDuration))
        assertEquals(listOf("45 min", "2 hr", "3 hr", "1.4 hr", "45.9 hr", "1,234 hr"), listOf(45, 120, 181, 85, 2754, 74070).map(::formatHours))
    }

    @Test fun `reads the built-in routines`() {
        assertEquals(5, builtIn.size)
        val cat = builtIn[0].steps.first { it.format == StepFormat.Reps }
        assertEquals("3 × 10 reps", cat.summary())
        assertEquals(330.0, cat.estimateSeconds(), 0.0) // 3 x 10 x 10 s + 2 rests of 15 s
    }

    @Test fun `a saved copy of a built-in adds its recording and nothing else`() {
        val template = builtIn[0]
        val loop = template.steps.first { it.format == StepFormat.Voice }
        val copy = template.copy(
            id = "copy", templateId = template.id, name = "Old name",
            steps = listOf(loop.copy(duration = 12.0, audioPath = "me/aum.webm"), template.steps[0].copy(duration = 1.0)),
        )
        val own = Routine(id = "mine", name = "Mine", steps = listOf(Step("a", "A", duration = 5.0)))
        val all = allRoutines(listOf(copy, own), builtIn)

        assertEquals(listOf("mine") + builtIn.map { it.id }, all.map { it.id })
        assertEquals("mine", all[0].savedId)
        val merged = all[1]
        assertEquals("copy", merged.savedId)
        assertEquals(template.name, merged.name)
        assertEquals(template.steps[0], merged.steps[0])
        merged.steps.first { it.id == loop.id }.run { assertEquals(12.0, duration, 0.0); assertEquals("me/aum.webm", audioPath) }
        assertNull(all[2].savedId)
    }

    @Test fun `works out time left and how much was done`() {
        val steps = listOf(
            Step("a", "A", format = StepFormat.Reps, sets = 2, reps = 3, repPace = 2.0, duration = 5.0),
            Step("b", "B", duration = 10.0),
        )
        val t = RoutineTimer(steps)
        t.play(0)
        assertEquals(17.0, steps[0].remainingSeconds(t.snapshot(0)), 0.0)
        t.tick(6_000) // resting
        assertEquals(11.0, steps[0].remainingSeconds(t.snapshot(6_000)), 0.0)
        t.tick(22_000) // half way through the second step
        assertEquals(75, completionPercent(steps, t.snapshot(22_000)))
        t.next(22_000)
        assertEquals(50, completionPercent(steps, t.snapshot(22_000)))
    }
}

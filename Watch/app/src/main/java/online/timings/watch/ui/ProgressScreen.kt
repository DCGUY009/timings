package online.timings.watch.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.Text
import online.timings.watch.data.DayTotal
import online.timings.watch.data.PastSession
import online.timings.watch.data.Repository
import online.timings.watch.data.formatDay
import online.timings.watch.data.localDay
import online.timings.watch.timer.formatHours
import online.timings.watch.timer.formatMinutes
import online.timings.watch.timer.plural
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

private const val RECENT = 3

/** The website's Progress page, as much of it as is worth reading on a wrist. */
@Composable
fun ProgressScreen(repository: Repository) {
    val data by repository.data.collectAsStateWithLifecycle()
    val progress = data.progress
    ListScreen {
        if (progress.recent.isEmpty()) {
            title("Nothing yet", "Finish a routine to see your progress here.")
            return@ListScreen
        }
        title(formatMinutes(progress.weekMinutes), "this week")
        custom { WeekChart(progress.week, it) }

        section("All time")
        fact("Streak", plural(progress.streakDays, "day"))
        fact("Best streak", plural(progress.bestStreak, "day"))
        fact("Sessions", "%,d".format(Locale.US, progress.sessions))
        fact("Time", formatHours(progress.minutes))

        section("Latest")
        progress.recent.take(RECENT).forEach { row(it.routineName, describe(it)) }
        if (data.unsent > 0) text("${plural(data.unsent, "session")} waiting to be sent")
    }
}

private fun describe(session: PastSession): String {
    val zone = ZoneId.systemDefault()
    val day = session.createdAt?.let { localDay(it, zone) }?.let { formatDay(it, LocalDate.now(zone)) }
    return listOfNotNull(day, formatMinutes(session.durationMinutes)).joinToString(", ")
}

private val DayTotal.ink get() = if (isToday) Palette.ink else Palette.ink3

/** Monday to Sunday: filled when there was a session, outlined today. */
@Composable
fun WeekLetters(week: List<DayTotal>, modifier: Modifier = Modifier) {
    val practiced = week.filter { it.practiced }.joinToString(", ") { it.name }
    val spoken = if (practiced.isEmpty()) "No sessions this week" else "Practiced this week: $practiced"
    Row(modifier.semantics { contentDescription = spoken }, Arrangement.Center) {
        for (day in week) {
            val circle = when {
                day.practiced -> Modifier.background(Palette.accent, CircleShape)
                day.isToday -> Modifier.border(1.5.dp, Palette.ink3, CircleShape)
                else -> Modifier
            }
            Box(Modifier.padding(horizontal = 1.dp).size(21.dp).then(circle), Alignment.Center) {
                Text(day.name.take(1), Modifier.clearAndSetSemantics {}, if (day.practiced) Palette.accentInk else day.ink, style = Type.label)
            }
        }
    }
}

/** Minutes per day, as shapes to compare; the number that matters is the title. */
@Composable
private fun WeekChart(week: List<DayTotal>, modifier: Modifier) {
    val peak = maxOf(1, week.maxOf { it.minutes })
    val spoken = week.filter { it.minutes > 0 }.joinToString(", ") { "${it.name} ${plural(it.minutes, "minute")}" }
    Row(
        modifier.padding(horizontal = 22.dp, vertical = 4.dp).clearAndSetSemantics { contentDescription = spoken.ifEmpty { "No minutes this week" } },
    ) {
        for (day in week) {
            Column(Modifier.weight(1f), Arrangement.spacedBy(5.dp), Alignment.CenterHorizontally) {
                Box(Modifier.height(56.dp), Alignment.BottomCenter) {
                    val empty = day.minutes == 0
                    val height = if (empty) 4f else maxOf(8f, 56f * day.minutes / peak)
                    Box(Modifier.width(if (empty) 4.dp else 8.dp).height(height.dp).background(if (empty) Palette.line else Palette.accent, CircleShape))
                }
                Text(day.name.take(1), color = day.ink, style = Type.label)
            }
        }
    }
}

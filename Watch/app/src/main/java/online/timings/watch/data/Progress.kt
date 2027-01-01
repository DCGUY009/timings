package online.timings.watch.data

import kotlinx.serialization.Serializable
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters
import java.util.Locale

/** The same sums as Frontend/src/utils/dates.ts. */

/** A finished session, as the API sends it */
@Serializable
data class PastSession(
    val id: String = "",
    val routineName: String = "",
    val createdAt: String? = null,
    val durationMinutes: Int = 0,
    val completionRate: Int = 100,
)

/** Over all sessions ever, worked out by the server */
@Serializable
data class Totals(
    val sessions: Int = 0,
    val minutes: Int = 0,
    val bestStreak: Int = 0,
    val latestRun: DayRun? = null,
)

data class DayTotal(val date: LocalDate, val minutes: Int, val practiced: Boolean, val isToday: Boolean) {
    val name: String get() = date.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.US)
}

/** What the home and Progress screens show */
data class Progress(
    /** Monday to Sunday */
    val week: List<DayTotal> = emptyList(),
    val streakDays: Int = 0,
    val bestStreak: Int = 0,
    val sessions: Int = 0,
    val minutes: Int = 0,
    /** Newest first */
    val recent: List<PastSession> = emptyList(),
) {
    val weekMinutes get() = week.sumOf { it.minutes }
}

/**
 * [synced] and [totals] are what the server last told us; [waiting] are the
 * sessions it does not have yet. [days] are all the days with a session.
 */
fun progress(
    synced: List<PastSession>,
    totals: Totals,
    waiting: List<PastSession>,
    days: Set<LocalDate>,
    today: LocalDate,
    zone: ZoneId,
): Progress {
    val recent = (waiting + synced).sortedByDescending { it.createdAt?.let(::instant) }
    val byDay = recent.groupBy { s -> s.createdAt?.let { localDay(it, zone) } }
    val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val streak = streak(days, today)
    return Progress(
        week = (0L..6L).map(monday::plusDays).map { date ->
            DayTotal(date, byDay[date].orEmpty().sumOf { it.durationMinutes }, practiced = date in days, isToday = date == today)
        },
        streakDays = streak,
        bestStreak = maxOf(totals.bestStreak, streak),
        sessions = totals.sessions + waiting.size,
        minutes = totals.minutes + waiting.sumOf { it.durationMinutes },
        recent = recent,
    )
}

/** For a server that does not send totals: the same, from the sessions it did send. */
fun totalsOf(sessions: List<PastSession>, zone: ZoneId): Totals {
    val days = practiceDays(sessions.mapNotNull { it.createdAt }, null, zone)
    return Totals(sessions.size, sessions.sumOf { it.durationMinutes }, bestStreak = days.maxOfOrNull { streak(days, it) } ?: 0)
}

/** Most recently done first; the ones never done keep their order. [sessions] are newest first. */
fun recentFirst(routines: List<Routine>, sessions: List<PastSession>): List<Routine> {
    val order = sessions.map { it.routineName }.distinct().withIndex().associate { it.value to it.index }
    return routines.sortedBy { order[it.name] ?: Int.MAX_VALUE }
}

private val monthDay = DateTimeFormatter.ofPattern("MMM d", Locale.US)

/** "Today", "Yesterday", "Tuesday" or "Jun 2" */
fun formatDay(day: LocalDate, today: LocalDate): String = when (ChronoUnit.DAYS.between(day, today)) {
    0L -> "Today"
    1L -> "Yesterday"
    in 2L..6L -> day.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.US)
    else -> monthDay.format(day)
}

package online.timings.watch.data

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The most recent unbroken run of days, worked out by the server */
@Serializable
data class DayRun(val start: String, val end: String)

/** Consecutive days practiced, ending today or (not yet broken) yesterday. */
fun streak(days: Set<LocalDate>, today: LocalDate): Int {
    fun endingAt(last: LocalDate) = generateSequence(last) { it.minusDays(1) }.takeWhile { it in days }.count()
    return endingAt(today).takeIf { it > 0 } ?: endingAt(today.minusDays(1))
}

/** Days with a session. `run` adds the days of a long streak whose oldest sessions were not sent. */
fun practiceDays(sessionTimes: List<String>, run: DayRun?, zone: ZoneId): Set<LocalDate> {
    val days = sessionTimes.mapNotNullTo(mutableSetOf()) { localDay(it, zone) }
    if (run != null) {
        val end = LocalDate.parse(run.end)
        generateSequence(LocalDate.parse(run.start)) { it.plusDays(1) }.takeWhile { it <= end }.forEach { days += it }
    }
    return days
}

fun instant(iso: String): Instant? =
    runCatching { DateTimeFormatter.ISO_OFFSET_DATE_TIME.parse(iso, Instant::from) }.getOrNull()

fun localDay(iso: String, zone: ZoneId): LocalDate? = instant(iso)?.atZone(zone)?.toLocalDate()

private val displayFormat = DateTimeFormatter.ofPattern("MMM d, yyyy '•' h:mm a", Locale.US)

/** Stored next to each session, e.g. "Jun 2, 2026 • 9:00 AM" */
fun sessionDisplayTime(at: ZonedDateTime): String = displayFormat.format(at)

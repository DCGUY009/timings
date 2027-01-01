package online.timings.watch.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import online.timings.watch.TimingsApp
import online.timings.watch.data.Routine
import online.timings.watch.data.StepType
import online.timings.watch.data.recentFirst
import online.timings.watch.timer.Phase
import online.timings.watch.timer.RunState
import online.timings.watch.timer.estimateSeconds
import online.timings.watch.timer.formatDuration
import online.timings.watch.timer.plural
import online.timings.watch.timer.summary

/** The week, and the one routine the person most likely came for. The rest is a scroll away. */
@Composable
fun HomeScreen(
    app: TimingsApp,
    onRoutine: (String) -> Unit,
    onResume: () -> Unit,
    onSignIn: () -> Unit,
    onProgress: () -> Unit,
    onSettings: () -> Unit,
) {
    val data by app.repository.data.collectAsStateWithLifecycle()
    val run by app.runner.state.collectAsStateWithLifecycle()
    val sessions = data.progress.recent
    val routines = remember(data.routines, sessions) { recentFirst(data.routines, sessions) }
    val starter = rememberStarter(app)

    // A list of its own for each account, so it starts at the top after signing in or out
    key(data.email) { ListScreen {
        if (data.email != null) {
            custom("week") {
                WeekLetters(data.progress.week, it.clip(CircleShape).clickable(onClickLabel = "Open progress", onClick = onProgress).padding(horizontal = 14.dp, vertical = 9.dp))
            }
        } else {
            // Signed out by the server. Anything else, like being offline, is no reason to worry: see Settings.
            data.syncError?.let { text(it, Palette.danger) }
        }

        val current = run
        val first = routines.firstOrNull()
        if (current != null) {
            title(current.routine.name, current.status(), key = "first", onClick = onResume)
            action(if (current.phase == Phase.Finished) "Summary" else "Open timer", key = "go", onClick = onResume)
        } else if (first != null) {
            title(first.name, first.size(), key = "first") { onRoutine(first.id) }
            action(if (starter.preparing) "Getting ready…" else "Start", enabled = !starter.preparing, key = "go") { starter.start(first) }
        }
        if (data.email == null && app.repository.canSignIn) {
            row("Sign in", "To keep your progress", color = Palette.accent, key = "signin", onClick = onSignIn)
        }

        section("Routines")
        for (r in if (current == null) routines.drop(1) else routines) {
            row(r.name, formatDuration(r.estimateSeconds()), key = r.id) { onRoutine(r.id) }
        }
        row("Settings", color = Palette.ink2, key = "settings", onClick = onSettings)
    } }
}

private fun RunState.status() = when {
    phase == Phase.Finished -> "Finished"
    phase == Phase.Countdown -> "Get ready"
    !snap.isPlaying -> "Paused"
    else -> "Step ${snap.stepIdx + 1} of ${routine.steps.size}"
}

private fun Routine.size() = "${formatDuration(estimateSeconds())}, ${plural(steps.size, "step")}"

@Composable
fun RoutineScreen(app: TimingsApp, id: String) {
    val data by app.repository.data.collectAsStateWithLifecycle()
    val run by app.runner.state.collectAsStateWithLifecycle()
    val routine = data.routines.find { it.id == id }
    val starter = rememberStarter(app)

    ListScreen {
        if (routine == null) {
            text("This routine is no longer here.")
            return@ListScreen
        }
        title(routine.name, routine.size())
        action(
            if (starter.preparing) "Getting ready…" else "Start",
            enabled = !starter.preparing && routine.steps.isNotEmpty(),
        ) { starter.start(routine) }
        run?.takeIf { it.phase != Phase.Finished }?.let { text("This ends ${it.routine.name}, which is still running.", Palette.danger) }
        if (routine.checklist.isNotEmpty()) {
            section("Before you start")
            routine.checklist.forEach { row(it.label, dot = Palette.line) }
        }
        section("Steps")
        routine.steps.forEach { row(it.name, it.summary(), dot = if (it.type == StepType.Rest) Palette.rest else Palette.accent) }
    }
}

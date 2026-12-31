package online.timings.watch.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.AlertDialog
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.FilledIconButton
import androidx.wear.compose.material3.FilledTonalIconButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.IconButtonDefaults
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ProgressIndicatorDefaults
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import online.timings.watch.R
import online.timings.watch.data.Repository
import online.timings.watch.data.StepFormat
import online.timings.watch.data.StepType
import online.timings.watch.timer.Phase
import online.timings.watch.timer.RoutineRunner
import online.timings.watch.timer.RunState
import online.timings.watch.timer.formatClock
import online.timings.watch.timer.formatMinutes
import online.timings.watch.timer.plural
import online.timings.watch.timer.remainingSeconds
import online.timings.watch.timer.summary
import kotlin.math.ceil
import kotlin.math.pow
import kotlin.math.sqrt

@Composable
fun RunScreen(runner: RoutineRunner, repository: Repository, ambient: Boolean, onClosed: () -> Unit) {
    val state by runner.state.collectAsStateWithLifecycle()
    val run = state
    if (run == null) {
        LaunchedEffect(Unit) { onClosed() }
        return
    }
    when {
        run.phase == Phase.Finished -> FinishScreen(run, repository, onDone = runner::end)
        ambient -> AmbientScreen(run)
        run.phase == Phase.Countdown -> CountdownScreen(run, runner)
        else -> TimerScreen(run, runner)
    }
}

@Composable
private fun TimerScreen(run: RunState, runner: RoutineRunner) {
    val snap = run.snap
    val step = run.step
    var confirmEnd by remember { mutableStateOf(false) }

    val isRest = snap.resting || step.type == StepType.Rest
    val tone = if (isRest) Palette.rest else Palette.accent
    val sets = if (step.setCount > 1) ", set ${snap.set} of ${step.setCount}" else ""
    val (big, caption) = when {
        snap.resting -> formatClock(snap.timeLeft) to "Rest, then set ${snap.set + 1}"
        step.format == StepFormat.Reps -> "${snap.rep}" to "of ${step.repCount}$sets"
        run.selfPaced -> "${step.repCount}" to "loops, tap ✓ when done"
        step.format == StepFormat.Voice -> "${snap.rep}" to "of ${step.repCount} loops"
        else -> formatClock(snap.timeLeft) to (run.next?.let { "Next: ${it.name}" } ?: "Last step")
    }
    // For reps the ring fills once per set; once per rep is too jumpy to read.
    // It takes a second to glide to its next position, so aim for where the phase will be by then.
    val soon = if (snap.isPlaying && snap.phaseMs > 0) minOf(1f, snap.progress + 1000f / snap.phaseMs) else snap.progress
    val progress = when {
        step.format == StepFormat.Reps && !snap.resting -> (snap.rep - 1 + soon) / step.repCount
        run.selfPaced -> 0f
        else -> soon
    }

    ScreenScaffold {
        BoxWithConstraints(Modifier.fillMaxSize(), Alignment.Center) {
            // A new ring for every phase, so it does not run backwards in between
            key(snap.stepIdx, snap.set, snap.resting) { Ring(progress, tone, moving = snap.isPlaying) }

            // The buttons follow the curve of the screen, just inside the ring.
            val radius = minOf(maxWidth, maxHeight) / 2
            val small = radius < 105.dp // a 40 mm watch
            val inside = radius - 11.dp
            val sideX = if (small) 50.dp else 55.dp
            val sideY = sqrt((inside - SIDE / 2).value.pow(2) - sideX.value.pow(2)).dp
            val mainY = inside - MAIN_HEIGHT / 2

            Column(
                Modifier.align(Alignment.TopCenter).height(radius + sideY - SIDE / 2 - 2.dp).padding(top = 25.dp),
                verticalArrangement = Arrangement.SpaceBetween,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        "${snap.stepIdx + 1} of ${run.routine.steps.size}",
                        style = MaterialTheme.typography.labelSmall,
                        color = Palette.ink2,
                    )
                    Text(
                        step.name,
                        Modifier.fillMaxWidth(0.72f),
                        style = MaterialTheme.typography.titleSmall,
                        textAlign = TextAlign.Center,
                        maxLines = if (small) 1 else 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(big, style = bigNumber(big, small), color = if (snap.isPlaying) Palette.ink else Palette.ink2, maxLines = 1)
                Text(
                    if (snap.isPlaying) caption else "Paused",
                    Modifier.fillMaxWidth(0.8f),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (snap.resting && snap.isPlaying) Palette.rest else Palette.ink2,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Box(Modifier.offset(-sideX, sideY)) {
                if (snap.isPlaying) SmallAction(R.drawable.ic_back, "Restart step, or press twice for the step before", runner::back)
                else SmallAction(R.drawable.ic_close, "End routine") { confirmEnd = true }
            }
            Box(Modifier.offset(y = mainY)) {
                when {
                    !snap.isPlaying -> MainAction(R.drawable.ic_play, "Resume", tone, runner::toggle)
                    run.selfPaced -> MainAction(R.drawable.ic_check, "Step done", tone, runner::voiceStepDone)
                    else -> MainAction(R.drawable.ic_pause, "Pause", tone, runner::toggle)
                }
            }
            Box(Modifier.offset(sideX, sideY)) {
                if (snap.isPlaying && run.selfPaced) SmallAction(R.drawable.ic_pause, "Pause", runner::toggle)
                else SmallAction(R.drawable.ic_next, "Skip step", runner::next)
            }
        }
    }

    EndDialog(
        run,
        visible = confirmEnd,
        onDismiss = { confirmEnd = false },
        onKeepGoing = {
            confirmEnd = false
            runner.toggle()
        },
        onSave = runner::saveAndEnd,
        onEnd = runner::end,
    )
}

@Composable
private fun Ring(progress: Float, color: Color, moving: Boolean) {
    // Glides from second to second
    val shown by animateFloatAsState(progress, if (moving) tween(1000, easing = LinearEasing) else snap(), label = "ring")
    CircularProgressIndicator(
        progress = { shown },
        modifier = Modifier.fillMaxSize().padding(2.dp),
        startAngle = 300f, // the gap at the top is for the clock
        endAngle = 240f,
        strokeWidth = 6.dp,
        colors = ProgressIndicatorDefaults.colors(indicatorColor = color, trackColor = Palette.line),
    )
}

@Composable
private fun bigNumber(text: String, small: Boolean): TextStyle = MaterialTheme.typography.displayLarge.copy(
    fontSize = if (small || text.length > 5) 36.sp else 44.sp,
    lineHeight = if (small) 38.sp else 46.sp,
    fontWeight = FontWeight.Medium,
    fontFeatureSettings = "tnum",
)

private val MAIN_HEIGHT = 48.dp
private val SIDE = 40.dp

@Composable
private fun MainAction(@DrawableRes icon: Int, label: String, color: Color, onClick: () -> Unit) = FilledIconButton(
    onClick = onClick,
    modifier = Modifier.size(width = 54.dp, height = MAIN_HEIGHT),
    colors = IconButtonDefaults.filledIconButtonColors(containerColor = color, contentColor = Palette.accentInk),
) { Icon(painterResource(icon), label, Modifier.size(28.dp)) }

@Composable
private fun SmallAction(@DrawableRes icon: Int, label: String, onClick: () -> Unit) = FilledTonalIconButton(
    onClick = onClick,
    modifier = Modifier.size(SIDE),
) { Icon(painterResource(icon), label, Modifier.size(22.dp)) }

@Composable
private fun EndDialog(
    run: RunState,
    visible: Boolean,
    onDismiss: () -> Unit,
    onKeepGoing: () -> Unit,
    onSave: () -> Unit,
    onEnd: () -> Unit,
) {
    AlertDialog(
        visible = visible,
        onDismissRequest = onDismiss,
        title = { Text("End this routine?", textAlign = TextAlign.Center) },
        text = {
            Text(
                if (run.canSaveEarly) "You did ${formatMinutes(run.minutes)}." else "Sessions under a minute aren't saved.",
                textAlign = TextAlign.Center,
            )
        },
    ) {
        if (run.canSaveEarly) {
            item { Button(onClick = onSave, Modifier.fillMaxWidth(), label = { Text("Save and end") }) }
        }
        item {
            Button(onClick = onKeepGoing, Modifier.fillMaxWidth(), colors = ButtonDefaults.filledTonalButtonColors(), label = { Text("Keep going") })
        }
        item {
            Button(
                onClick = onEnd,
                Modifier.fillMaxWidth(),
                colors = ButtonDefaults.filledTonalButtonColors(contentColor = Palette.danger),
                label = { Text(if (run.canSaveEarly) "End without saving" else "End routine") },
            )
        }
    }
}

/** Time to get into position. A tap starts right away. */
@Composable
private fun CountdownScreen(run: RunState, runner: RoutineRunner) = ScreenScaffold {
    Column(
        Modifier.fillMaxSize().padding(top = 28.dp, bottom = 14.dp),
        verticalArrangement = Arrangement.SpaceBetween,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Get ready", style = MaterialTheme.typography.titleMedium)
        Text("${run.countdown}", style = bigNumber("0", small = false).copy(fontSize = 56.sp, lineHeight = 56.sp))
        Text(
            "${run.step.name}, ${run.step.summary()}",
            Modifier.fillMaxWidth(0.76f),
            style = MaterialTheme.typography.bodySmall,
            color = Palette.ink2,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            SmallAction(R.drawable.ic_close, "Cancel", runner::end)
            MainAction(R.drawable.ic_play, "Start now", Palette.accent, runner::begin)
        }
    }
}

/** Always-on display: thin, dark and without seconds, because it only redraws once a minute. */
@Composable
private fun AmbientScreen(run: RunState) {
    val step = run.step
    val left = step.remainingSeconds(run.snap)
    val status = when {
        run.phase == Phase.Countdown -> "Get ready"
        !run.snap.isPlaying -> "Paused"
        step.format == StepFormat.Voice -> plural(step.repCount, "loop")
        left < 60 -> "Under a minute left"
        else -> "${formatMinutes(ceil(left / 60).toInt())} left"
    }
    ScreenScaffold {
        Column(Modifier.fillMaxSize(), Arrangement.Center, Alignment.CenterHorizontally) {
            Text("${run.snap.stepIdx + 1} of ${run.routine.steps.size}", style = MaterialTheme.typography.labelSmall, color = Palette.ink2)
            Text(
                step.name,
                Modifier.fillMaxWidth(0.76f).padding(vertical = 6.dp),
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Normal),
                color = Palette.ink2,
                textAlign = TextAlign.Center,
                maxLines = 3,
            )
            Text(status, style = MaterialTheme.typography.bodyMedium, color = Palette.ink2)
        }
    }
}

@Composable
private fun FinishScreen(run: RunState, repository: Repository, onDone: () -> Unit) {
    val data by repository.data.collectAsStateWithLifecycle()
    val stepCount = run.routine.steps.size
    val didSomething = run.snap.completed > 0

    ListScreen {
        header(if (didSomething) "Well done" else "Routine ended")
        text(
            when {
                !didSomething -> "You skipped every step, so this session was not saved."
                !run.saved -> "Sign in to save your sessions."
                data.unsent > 0 -> "Saved. It will be sent when the watch is online."
                else -> "Saved to your progress."
            },
        )
        if (didSomething) {
            custom { modifier ->
                Column(modifier.padding(horizontal = 12.dp, vertical = 4.dp)) {
                    Fact("Time", formatMinutes(run.minutes))
                    Fact("Steps done", "${run.snap.completed} of $stepCount")
                    if (run.saved) Fact("Streak", plural(data.streakDays, "day"))
                }
            }
        }
        button("Done", filled = true, onClick = onDone)
    }
}

@Composable
private fun Fact(label: String, value: String) = Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), Arrangement.SpaceBetween) {
    Text(label, style = MaterialTheme.typography.bodyMedium, color = Palette.ink2)
    Text(value, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium))
}

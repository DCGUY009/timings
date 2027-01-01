package online.timings.watch.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.AlertDialog
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import online.timings.watch.R
import online.timings.watch.data.Repository
import online.timings.watch.data.StepFormat
import online.timings.watch.data.StepType
import online.timings.watch.timer.Phase
import online.timings.watch.timer.RoutineRunner
import online.timings.watch.timer.RunState
import online.timings.watch.timer.estimateSeconds
import online.timings.watch.timer.formatClock
import online.timings.watch.timer.formatMinutes
import online.timings.watch.timer.plural
import online.timings.watch.timer.remainingSeconds
import online.timings.watch.timer.summary
import kotlin.math.PI
import kotlin.math.ceil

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

/** One number, one line under it, and the whole routine as a ring of steps. */
@Composable
private fun TimerScreen(run: RunState, runner: RoutineRunner) {
    val snap = run.snap
    val step = run.step
    var confirmEnd by remember { mutableStateOf(false) }

    val set = if (step.setCount > 1) ", set ${snap.set} of ${step.setCount}" else ""
    val (big, caption) = when {
        snap.resting -> formatClock(snap.timeLeft) to "Rest, then set ${snap.set + 1}"
        step.format == StepFormat.Reps -> "${snap.rep}" to "of ${step.repCount}$set"
        run.selfPaced -> "${step.repCount}" to "loops, then tap ✓"
        step.format == StepFormat.Voice -> "${snap.rep}" to "of ${step.repCount} loops"
        // What comes next only matters when it is about to
        snap.timeLeft <= 10 -> formatClock(snap.timeLeft) to (run.next?.let { "Next: ${it.name}" } ?: "Last step")
        else -> formatClock(snap.timeLeft) to "${snap.stepIdx + 1} of ${run.routine.steps.size}"
    }

    ScreenScaffold(timeText = {}) {
        BoxWithConstraints(Modifier.fillMaxSize(), Alignment.Center) {
            StepRing(run)
            val small = isSmallWatch()
            val radius = maxWidth / 2

            Column(
                Modifier.align(Alignment.TopCenter).height(radius * if (small) 1.3f else 1.36f).padding(top = radius * if (small) 0.23f else 0.25f),
                Arrangement.SpaceBetween,
                Alignment.CenterHorizontally,
            ) {
                Text(
                    step.name,
                    Modifier.fillMaxWidth(0.58f),
                    color = Palette.ink2,
                    style = Type.name,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    big,
                    color = if (snap.isPlaying) Palette.ink else Palette.ink3,
                    style = Type.number(if (small) (if (big.length > 5) 36 else 44) else if (big.length > 5) 42 else 56),
                    maxLines = 1,
                )
                Text(
                    if (snap.isPlaying) caption else "Paused",
                    Modifier.fillMaxWidth(0.74f),
                    color = if (snap.resting && snap.isPlaying) Palette.rest else Palette.ink3,
                    style = Type.detail,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            val sideX = radius * 0.5f
            val sideY = radius * 0.53f
            val mainY = radius * if (small) 0.61f else 0.65f
            Box(Modifier.offset(-sideX, sideY)) {
                if (snap.isPlaying) QuietAction(R.drawable.ic_back, "Restart step, or press twice for the step before", runner::back)
                else QuietAction(R.drawable.ic_close, "End routine") { confirmEnd = true }
            }
            Box(Modifier.offset(y = mainY)) {
                val tone = if (snap.resting || step.type == StepType.Rest) Palette.rest else Palette.accent
                when {
                    !snap.isPlaying -> MainAction(R.drawable.ic_play, "Resume", tone, onClick = runner::toggle)
                    run.selfPaced -> MainAction(R.drawable.ic_check, "Step done", tone, onClick = runner::voiceStepDone)
                    // Nothing to do while it runs, so nothing that shouts
                    else -> MainAction(R.drawable.ic_pause, "Pause", Palette.surface, Palette.ink, runner::toggle)
                }
            }
            Box(Modifier.offset(sideX, sideY)) {
                if (snap.isPlaying && run.selfPaced) QuietAction(R.drawable.ic_pause, "Pause", runner::toggle)
                else QuietAction(R.drawable.ic_next, "Skip step", runner::next)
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

private const val MAX_SEGMENTS = 24

/** The routine as a ring of steps, like the Timings logo. The current step fills as it goes. */
@Composable
private fun StepRing(run: RunState) {
    val steps = run.routine.steps
    val snap = run.snap
    val moving = snap.isPlaying && !run.selfPaced
    // It takes a second to glide to its next position, so aim for where the step will be by then.
    val left = run.step.remainingSeconds(snap) - if (moving) 1 else 0
    val stepDone = (1 - left / maxOf(1.0, run.step.estimateSeconds())).coerceIn(0.0, 1.0).toFloat()
    val target = snap.stepIdx + stepDone
    val at = remember { Animatable(target) }
    LaunchedEffect(target, moving) {
        // Never backwards, nor across a step that was skipped
        if (moving && target > at.value && target - at.value < 1f) at.animateTo(target, tween(1000, easing = LinearEasing)) else at.snapTo(target)
    }
    val many = steps.size > MAX_SEGMENTS
    Ring(if (many) 1 else steps.size) { i ->
        if (many) at.value / steps.size to Palette.accent
        else (at.value - i) to (if (steps[i].type == StepType.Rest) Palette.rest else Palette.accent)
    }
}

/** A thin ring in equal parts, clockwise from the top. [part] says how full each is, and its colour. */
@Composable
private fun Ring(parts: Int, part: (Int) -> Pair<Float, Color>) = Canvas(Modifier.fillMaxSize().padding(5.dp)) {
    val width = 4.dp.toPx()
    val size = Size(size.width - width, size.height - width)
    val degreesPerPx = 360f / (PI.toFloat() * size.width)
    // Round ends stick out by half the width on both sides; leave 4 dp between them.
    val gap = if (parts == 1) 0f else (width + 4.dp.toPx()) * degreesPerPx
    val sweep = 360f / parts - gap
    fun arc(color: Color, start: Float, degrees: Float) =
        drawArc(color, start, degrees, useCenter = false, topLeft = Offset(width / 2, width / 2), size = size, style = Stroke(width, cap = StrokeCap.Round))
    for (i in 0 until parts) {
        val start = -90f + i * 360f / parts + gap / 2
        arc(Palette.line, start, sweep)
        val (full, color) = part(i)
        if (full > 0) arc(color, start, sweep * full.coerceAtMost(1f))
    }
}

@Composable
private fun MainAction(@DrawableRes icon: Int, label: String, color: Color, ink: Color = Palette.accentInk, onClick: () -> Unit) =
    Box(Modifier.size(if (isSmallWatch()) 48.dp else 52.dp).clip(CircleShape).background(color).clickable(onClick = onClick), Alignment.Center) {
        Icon(painterResource(icon), label, Modifier.size(26.dp), tint = ink)
    }

/** An icon alone, with a full-size place to tap */
@Composable
private fun QuietAction(@DrawableRes icon: Int, label: String, onClick: () -> Unit) =
    Box(Modifier.size(48.dp).clip(CircleShape).clickable(onClick = onClick), Alignment.Center) {
        Icon(painterResource(icon), label, Modifier.size(22.dp), tint = Palette.ink2)
    }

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
        title = { Text("End this routine?", style = Type.title, textAlign = TextAlign.Center) },
        text = {
            Text(
                if (run.canSaveEarly) "You did ${formatMinutes(run.minutes)}." else "Sessions under a minute aren't saved.",
                color = Palette.ink2,
                style = Type.detail,
                textAlign = TextAlign.Center,
            )
        },
    ) {
        if (run.canSaveEarly) item { Choice("Save and end", filled = true, onClick = onSave) }
        item { Choice("Keep going", filled = !run.canSaveEarly, onClick = onKeepGoing) }
        item { Choice(if (run.canSaveEarly) "End without saving" else "End routine", color = Palette.danger, onClick = onEnd) }
    }
}

@Composable
private fun Choice(label: String, filled: Boolean = false, color: Color = Palette.ink, onClick: () -> Unit) = Button(
    onClick = onClick,
    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp).height(48.dp),
    colors = if (filled) ButtonDefaults.buttonColors() else ButtonDefaults.childButtonColors(contentColor = color),
    contentPadding = PaddingValues(horizontal = 8.dp),
) { Text(label, Modifier.fillMaxWidth(), style = Type.body, textAlign = TextAlign.Center, maxLines = 1) }

/** Time to get into position. A tap anywhere starts right away, as on the website. */
@Composable
private fun CountdownScreen(run: RunState, runner: RoutineRunner) = ScreenScaffold(timeText = {}) {
    val total = remember { maxOf(1, run.countdown) }
    val done = remember { Animatable(0f) }
    LaunchedEffect(Unit) { done.animateTo(1f, tween(total * 1000, easing = LinearEasing)) }
    BoxWithConstraints(
        Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, indication = null, onClickLabel = "Start now", onClick = runner::begin),
        Alignment.Center,
    ) {
        Ring(1) { done.value to Palette.accent }
        val radius = maxWidth / 2
        Column(
            Modifier.align(Alignment.TopCenter).height(radius * 1.52f).padding(top = radius * 0.3f),
            Arrangement.SpaceBetween,
            Alignment.CenterHorizontally,
        ) {
            Text("Get ready", color = Palette.ink2, style = Type.detail)
            Text("${run.countdown}", color = Palette.ink, style = Type.number(if (isSmallWatch()) 50 else 62))
            Text(
                run.step.name,
                Modifier.fillMaxWidth(0.66f),
                color = Palette.ink,
                style = Type.name,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Box(Modifier.offset(y = radius * 0.68f)) { QuietAction(R.drawable.ic_close, "Cancel", runner::end) }
    }
}

/** Always-on display: dark and without seconds, because it only redraws once a minute. */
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
        Column(Modifier.fillMaxSize(), Arrangement.spacedBy(6.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Text(step.name, Modifier.fillMaxWidth(0.76f), Palette.ink2, style = Type.body, textAlign = TextAlign.Center, maxLines = 3)
            Text(status, color = Palette.ink3, style = Type.detail)
        }
    }
}

@Composable
private fun FinishScreen(run: RunState, repository: Repository, onDone: () -> Unit) {
    val data by repository.data.collectAsStateWithLifecycle()
    val done = run.snap.completed
    val total = run.routine.steps.size

    ListScreen {
        if (done == 0) {
            title("Routine ended", "You skipped every step, so it was not saved.")
        } else {
            title("Well done", "${formatMinutes(run.minutes)}, ${if (done == total) plural(total, "step") else "$done of $total steps"}")
            if (run.saved) custom { WeekLetters(data.progress.week, it.padding(vertical = 8.dp)) }
            // Only worth a line when it is not simply saved
            if (!run.saved) text("Sign in to save your sessions.")
            else if (data.unsent > 0) text("Will be sent when the watch is online.")
        }
        action("Done", onClick = onDone)
    }
}

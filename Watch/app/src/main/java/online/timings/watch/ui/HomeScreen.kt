package online.timings.watch.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.timings.watch.TimingsApp
import online.timings.watch.timer.estimateSeconds
import online.timings.watch.timer.formatDuration
import online.timings.watch.timer.plural
import online.timings.watch.timer.summary

@Composable
fun HomeScreen(app: TimingsApp, onRoutine: (String) -> Unit, onResume: () -> Unit, onSignIn: () -> Unit, onSettings: () -> Unit) {
    val data by app.repository.data.collectAsStateWithLifecycle()
    val run by app.runner.state.collectAsStateWithLifecycle()

    // A list of its own for each account, so it starts at the top after signing in or out
    key(data.email) { ListScreen {
        header(if (data.streakDays > 0) "${data.streakDays} day streak" else "Timings")
        run?.let { button("Back to timer", it.routine.name, filled = true, key = "resume", onClick = onResume) }
        if (data.email == null && app.repository.canSignIn) {
            button("Sign in", "To see your own routines", key = "signin", onClick = onSignIn)
        }
        // Signed out by the server. Anything else, like being offline, is no reason to worry: see Settings.
        if (data.email == null) data.syncError?.let { text(it, Palette.danger) }
        for (r in data.routines) {
            button(r.name, "${formatDuration(r.estimateSeconds())}, ${plural(r.steps.size, "step")}", key = r.id) { onRoutine(r.id) }
        }
        button("Settings", key = "settings", onClick = onSettings)
    } }
}

@Composable
fun RoutineScreen(app: TimingsApp, id: String) {
    val data by app.repository.data.collectAsStateWithLifecycle()
    val run by app.runner.state.collectAsStateWithLifecycle()
    val routine = data.routines.find { it.id == id }
    val scope = rememberCoroutineScope()
    var preparing by remember { mutableStateOf(false) }

    fun start() {
        if (routine == null || preparing) return
        preparing = true
        scope.launch {
            // Normally on the watch already. Without its recording a voice step still works, at the person's own pace.
            val recordings = withTimeoutOrNull(15_000) { app.repository.recordings(routine) }.orEmpty()
            app.runner.start(routine, recordings)
            preparing = false
        }
    }

    // Lets the watch face show the running routine. The timer works either way.
    val context = LocalContext.current
    val askToNotify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { start() }
    fun onStart() {
        val permission = Manifest.permission.POST_NOTIFICATIONS
        val ask = Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, permission) != PackageManager.PERMISSION_GRANTED
        if (ask) askToNotify.launch(permission) else start()
    }

    ListScreen {
        if (routine == null) {
            text("This routine is no longer here.")
            return@ListScreen
        }
        header(routine.name)
        button(
            label = if (preparing) "Getting ready…" else "Start",
            secondary = "${formatDuration(routine.estimateSeconds())}, ${plural(routine.steps.size, "step")}",
            filled = true,
            enabled = !preparing && routine.steps.isNotEmpty(),
            onClick = ::onStart,
        )
        if (run != null) text("This ends ${run?.routine?.name}, which is still running.", Palette.danger)
        if (routine.checklist.isNotEmpty()) {
            header("Before you start")
            routine.checklist.forEach { text(it.label, Palette.ink) }
        }
        header("Steps")
        routine.steps.forEach { text("${it.name}, ${it.summary()}", Palette.ink) }
    }
}

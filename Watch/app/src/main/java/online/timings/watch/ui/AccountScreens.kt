package online.timings.watch.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.SwitchButton
import androidx.wear.compose.material3.SwitchButtonDefaults
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import online.timings.watch.BuildConfig
import online.timings.watch.TimingsApp
import online.timings.watch.data.Repository
import online.timings.watch.timer.plural

/** One attempt to sign in at a time, with what went wrong last. */
private class Attempt(private val scope: CoroutineScope, private val onDone: () -> Unit) {
    var error by mutableStateOf<String?>(null)
    var busy by mutableStateOf(false)
        private set
    private var job: Job? = null

    fun start(signIn: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        job = scope.launch {
            try {
                signIn()
                onDone()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "Something went wrong. Please try again."
            } finally {
                busy = false
            }
        }
    }

    fun cancel() {
        job?.cancel()
    }
}

@Composable
private fun rememberAttempt(onDone: () -> Unit): Attempt {
    val scope = rememberCoroutineScope()
    return remember { Attempt(scope, onDone) }
}

@Composable
fun SignInScreen(repository: Repository, onDone: () -> Unit) {
    val attempt = rememberAttempt(onDone)
    var code by remember { mutableStateOf<String?>(null) }
    // The code has to stay readable while the person types it elsewhere.
    val view = LocalView.current
    DisposableEffect(attempt.busy) {
        view.keepScreenOn = attempt.busy
        onDispose { view.keepScreenOn = false }
    }
    ListScreen {
        if (attempt.busy) {
            val shown = code
            if (shown == null) {
                title("Getting a code…")
            } else {
                text("On your phone, open\ntimings.online/watch")
                custom {
                    Text(
                        shown.chunked(4).joinToString("-"),
                        it.padding(vertical = 10.dp),
                        style = Type.number(28).copy(letterSpacing = 1.sp),
                        color = Palette.accent,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            action("Cancel", filled = false, onClick = attempt::cancel)
        } else {
            title("Sign in", "With a code, on your phone")
            attempt.error?.let { text(it, Palette.danger) }
            action("Get a code") {
                code = null
                attempt.start { repository.signInWithWebsite { code = it } }
            }
        }
    }
}

@Composable
fun SettingsScreen(app: TimingsApp, onSignIn: () -> Unit) {
    val settings by app.settings.values.collectAsStateWithLifecycle()
    val data by app.repository.data.collectAsStateWithLifecycle()
    ListScreen {
        title("Settings")
        custom { modifier ->
            SwitchButton(
                checked = settings.chimes,
                onCheckedChange = app.settings::setChimes,
                modifier = modifier,
                colors = SwitchButtonDefaults.switchButtonColors(checkedContainerColor = Color.Transparent, uncheckedContainerColor = Color.Transparent),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 5.dp),
                secondaryLabel = { Text("Never while on silent", color = Palette.ink3, style = Type.detail) },
                label = { Text("Chimes", style = Type.body) },
            )
        }
        row("Countdown", if (settings.countdown == 0) "Off" else "${settings.countdown} sec before the start", onClick = app.settings::nextCountdown)
        if (data.email != null) {
            section(data.email.orEmpty())
            data.syncError?.let { text(it, Palette.danger) }
            val waiting = if (data.unsent > 0) "${plural(data.unsent, "session")} waiting" else null
            row(if (data.syncing) "Syncing…" else "Sync now", waiting, enabled = !data.syncing, onClick = app.repository::sync)
            row("Sign out", onClick = app.repository::signOut)
        } else if (app.repository.canSignIn) {
            row("Sign in", onClick = onSignIn)
        }
        section("timings.online/privacy")
        text("Version ${BuildConfig.VERSION_NAME}", Palette.ink3)
    }
}

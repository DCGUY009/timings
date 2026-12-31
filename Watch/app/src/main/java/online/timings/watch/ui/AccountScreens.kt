package online.timings.watch.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.SwitchButton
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
fun SignInScreen(repository: Repository, onEmail: () -> Unit, onDone: () -> Unit) {
    val attempt = rememberAttempt(onDone)
    var code by remember { mutableStateOf<String?>(null) }
    // The code has to stay readable while the person types it elsewhere.
    val view = LocalView.current
    DisposableEffect(attempt.busy) {
        view.keepScreenOn = attempt.busy
        onDispose { view.keepScreenOn = false }
    }
    ListScreen {
        header("Sign in")
        if (attempt.busy) {
            val shown = code
            if (shown == null) {
                text("Getting a code…", Palette.ink)
            } else {
                text("On your phone or computer, open\ntimings.online/watch\nand enter", Palette.ink)
                custom {
                    Text(
                        shown.chunked(4).joinToString("-"),
                        it,
                        style = MaterialTheme.typography.titleLarge.copy(letterSpacing = 1.sp),
                        color = Palette.accent,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            button("Cancel", onClick = attempt::cancel)
        } else {
            attempt.error?.let { text(it, Palette.danger) }
            button("Google", "With a code on your phone") {
                code = null
                attempt.start { repository.signInWithWebsite { code = it } }
            }
            button("Email and password", onClick = onEmail)
        }
    }
}

@Composable
fun EmailSignInScreen(repository: Repository, onDone: () -> Unit) {
    val attempt = rememberAttempt(onDone)
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    fun signIn() {
        if (email.isBlank() || password.isEmpty()) attempt.error = "Enter your email and password."
        else attempt.start { repository.signInWithPassword(email.trim(), password) }
    }
    ListScreen {
        header("Sign in")
        custom { Field("Email", email, { email = it }, it, KeyboardType.Email, ImeAction.Next) }
        custom { Field("Password", password, { password = it }, it, KeyboardType.Password, ImeAction.Done, onDone = ::signIn) }
        attempt.error?.let { text(it, Palette.danger) }
        button(if (attempt.busy) "Signing in…" else "Sign in", filled = true, enabled = !attempt.busy, onClick = ::signIn)
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier,
    type: KeyboardType,
    action: ImeAction,
    onDone: () -> Unit = {},
) = BasicTextField(
    value = value,
    onValueChange = onChange,
    modifier = modifier.semantics { contentDescription = label },
    singleLine = true,
    textStyle = MaterialTheme.typography.bodyLarge.copy(color = Palette.ink),
    cursorBrush = SolidColor(Palette.accent),
    keyboardOptions = KeyboardOptions(keyboardType = type, imeAction = action, autoCorrectEnabled = false),
    keyboardActions = KeyboardActions(onDone = { defaultKeyboardAction(ImeAction.Done); onDone() }),
    visualTransformation = if (type == KeyboardType.Password) PasswordVisualTransformation() else VisualTransformation.None,
    decorationBox = { field ->
        Box(Modifier.clip(RoundedCornerShape(26.dp)).background(Palette.surface).padding(horizontal = 16.dp, vertical = 14.dp)) {
            if (value.isEmpty()) Text(label, style = MaterialTheme.typography.bodyLarge, color = Palette.ink2)
            field()
        }
    },
)

@Composable
fun SettingsScreen(app: TimingsApp, onSignIn: () -> Unit) {
    val settings by app.settings.values.collectAsStateWithLifecycle()
    val data by app.repository.data.collectAsStateWithLifecycle()
    ListScreen {
        header("Settings")
        custom { modifier ->
            SwitchButton(
                checked = settings.chimes,
                onCheckedChange = app.settings::setChimes,
                modifier = modifier,
                secondaryLabel = { Text("Never while on silent") },
                label = { Text("Chimes") },
            )
        }
        button("Get ready", if (settings.countdown == 0) "Off" else "${settings.countdown} sec", onClick = app.settings::nextCountdown)
        if (data.email != null) {
            header("Account")
            text(data.email.orEmpty(), Palette.ink)
            if (data.unsent > 0) text("${plural(data.unsent, "session")} waiting to be sent")
            data.syncError?.let { text(it, Palette.danger) }
            button(if (data.syncing) "Syncing…" else "Sync now", enabled = !data.syncing, onClick = app.repository::sync)
            button("Sign out", onClick = app.repository::signOut)
        } else if (app.repository.canSignIn) {
            button("Sign in", onClick = onSignIn)
        }
        text("Version ${BuildConfig.VERSION_NAME}")
    }
}

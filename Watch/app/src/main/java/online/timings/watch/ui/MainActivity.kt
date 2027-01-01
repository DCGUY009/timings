package online.timings.watch.ui

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.ambient.AmbientLifecycleObserver
import androidx.wear.compose.foundation.CurvedTextStyle
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.TimeText
import androidx.wear.compose.material3.curvedText
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import online.timings.watch.TimingsApp

class MainActivity : ComponentActivity() {
    private val app get() = application as TimingsApp
    private var started = false

    /** The dimmed "always on" display */
    private var ambient by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        lifecycle.addObserver(
            AmbientLifecycleObserver(this, object : AmbientLifecycleObserver.AmbientLifecycleCallback {
                override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) {
                    ambient = true
                    updateOnScreen()
                }

                /** Once a minute */
                override fun onUpdateAmbient() = app.runner.refresh()

                override fun onExitAmbient() {
                    ambient = false
                    updateOnScreen()
                }
            }),
        )
        setContent { TimingsTheme { Screens(app, isAmbient = { ambient }) } }
    }

    override fun onStart() {
        super.onStart()
        started = true
        updateOnScreen()
        app.repository.refresh() // it may be another day
        app.repository.sync()
    }

    override fun onStop() {
        started = false
        updateOnScreen()
        super.onStop()
    }

    private fun updateOnScreen() {
        app.runner.onScreen = started && !ambient
    }
}

@Composable
private fun Screens(app: TimingsApp, isAmbient: () -> Boolean) {
    val nav = rememberSwipeDismissableNavController()
    val run by app.runner.state.collectAsStateWithLifecycle()

    // Opening the app, or tapping the watch face, goes straight to the routine that is running.
    val running = run != null
    LaunchedEffect(running) {
        if (running) {
            nav.navigate("run") {
                popUpTo("home")
                launchSingleTop = true
            }
        }
    }

    AppScaffold(timeText = { TimeText { time -> curvedText(time, style = CurvedTextStyle(Type.label.copy(color = Palette.ink2))) } }) {
        SwipeDismissableNavHost(nav, startDestination = "home") {
            composable("home") {
                HomeScreen(
                    app = app,
                    onRoutine = { nav.navigate("routine/$it") },
                    onResume = { nav.navigate("run") },
                    onSignIn = { nav.navigate("signin") },
                    onProgress = { nav.navigate("progress") },
                    onSettings = { nav.navigate("settings") },
                )
            }
            composable("routine/{id}") { entry ->
                RoutineScreen(app, entry.arguments?.getString("id").orEmpty())
            }
            composable("run") {
                // Asked here, not passed as a value: the navigation graph would hold on to the first one.
                RunScreen(app.runner, app.repository, isAmbient(), onClosed = { nav.popBackStack("home", inclusive = false) })
            }
            composable("progress") { ProgressScreen(app.repository) }
            composable("settings") { SettingsScreen(app, onSignIn = { nav.navigate("signin") }) }
            composable("signin") {
                SignInScreen(app.repository, onDone = { nav.popBackStack("home", inclusive = false) })
            }
        }
    }
}

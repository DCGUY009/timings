package online.timings.watch.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.timings.watch.TimingsApp
import online.timings.watch.data.Routine

/** Starts a routine, once its recordings are here and the person was asked about notifications. */
class Starter(private val app: TimingsApp, private val context: Context, private val scope: CoroutineScope) {
    var preparing by mutableStateOf(false)
        private set
    private var wanted: Routine? = null
    internal var askToNotify: () -> Unit = {}

    fun start(routine: Routine) {
        if (preparing) return
        wanted = routine
        // Lets the watch face show the running routine. The timer works either way.
        val permission = Manifest.permission.POST_NOTIFICATIONS
        val ask = Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, permission) != PackageManager.PERMISSION_GRANTED
        if (ask) askToNotify() else go()
    }

    internal fun go() {
        val routine = wanted ?: return
        wanted = null
        preparing = true
        scope.launch {
            // Normally on the watch already. Without its recording a voice step still works, at the person's own pace.
            val recordings = withTimeoutOrNull(15_000) { app.repository.recordings(routine) }.orEmpty()
            app.runner.start(routine, recordings)
            preparing = false
        }
    }
}

@Composable
fun rememberStarter(app: TimingsApp): Starter {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val starter = remember { Starter(app, context, scope) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { starter.go() }
    starter.askToNotify = { launcher.launch(Manifest.permission.POST_NOTIFICATIONS) }
    return starter
}

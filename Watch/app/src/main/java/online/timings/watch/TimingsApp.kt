package online.timings.watch

import android.app.Application
import online.timings.watch.data.Repository
import online.timings.watch.data.Settings
import online.timings.watch.timer.RoutineRunner

class TimingsApp : Application() {
    val settings by lazy { Settings(this) }
    val repository by lazy { Repository(this) }
    val runner by lazy { RoutineRunner(this, settings, repository) }
}

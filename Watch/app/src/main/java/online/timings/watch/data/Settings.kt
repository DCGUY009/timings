package online.timings.watch.data

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Choices that belong to this watch only. */
class Settings(context: Context) {
    data class Values(
        val chimes: Boolean,
        /** Seconds to get into position before the first step; 0 is off */
        val countdown: Int,
    )

    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val _values = MutableStateFlow(Values(prefs.getBoolean("chimes", true), prefs.getInt("countdown", 5)))
    val values = _values.asStateFlow()

    fun setChimes(on: Boolean) = save(_values.value.copy(chimes = on))

    /** Off, 5 sec, 10 sec, as on the website */
    fun nextCountdown() = save(_values.value.copy(countdown = (_values.value.countdown + 5) % 15))

    private fun save(values: Values) {
        prefs.edit { putBoolean("chimes", values.chimes).putInt("countdown", values.countdown) }
        _values.value = values
    }
}

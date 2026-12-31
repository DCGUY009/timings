package online.timings.watch.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme

/** The website's dark theme (Frontend/src/index.css), on black to save the battery. */
object Palette {
    val ink = Color(0xFFF1F3F5)
    val ink2 = Color(0xFFAEB6C1)
    /** The one action colour, and "work" on the timer */
    val accent = Color(0xFF86D7E0)
    val accentInk = Color(0xFF06272C)
    /** Rest periods only, so the timer reads at a glance */
    val rest = Color(0xFFB3B8FF)
    val restInk = Color(0xFF14163A)
    val surface = Color(0xFF1F252D)
    val line = Color(0xFF353D48)
    val danger = Color(0xFFFF9A90)
    val dangerInk = Color(0xFF2F0A06)
}

@Composable
fun TimingsTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = ColorScheme(
        primary = Palette.accent,
        primaryDim = Palette.accent,
        primaryContainer = Color(0xFF0E3F47),
        onPrimary = Palette.accentInk,
        onPrimaryContainer = Palette.ink,
        secondary = Palette.accent,
        secondaryDim = Palette.accent,
        secondaryContainer = Palette.surface,
        onSecondary = Palette.accentInk,
        onSecondaryContainer = Palette.ink,
        tertiary = Palette.rest,
        tertiaryDim = Palette.rest,
        onTertiary = Palette.restInk,
        surfaceContainerLow = Color(0xFF15191F),
        surfaceContainer = Palette.surface,
        surfaceContainerHigh = Color(0xFF2A313B),
        onSurface = Palette.ink,
        onSurfaceVariant = Palette.ink2,
        outline = Color(0xFF8A93A0),
        outlineVariant = Palette.line,
        background = Color.Black,
        onBackground = Palette.ink,
        error = Palette.danger,
        onError = Palette.dangerInk,
    ),
    content = content,
)

package online.timings.watch.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.ColorScheme
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Typography
import online.timings.watch.R

/** The website's dark theme (Frontend/src/index.css), on black to save the battery. */
object Palette {
    /** Text: primary, secondary, quiet */
    val ink = Color(0xFFF1F3F5)
    val ink2 = Color(0xFFAEB6C1)
    val ink3 = Color(0xFF8A93A0)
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

/** The website's typeface */
@OptIn(ExperimentalTextApi::class)
private val Figtree = FontFamily(
    listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold).map {
        Font(R.font.figtree, it, variationSettings = FontVariation.Settings(FontVariation.weight(it.weight)))
    },
)

/** All the text sizes there are. Few on purpose: size and ink say what matters, not boxes. */
object Type {
    private fun style(size: Int, line: Int, weight: FontWeight) =
        TextStyle(fontFamily = Figtree, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight)

    /** What the screen is about */
    val title = style(20, 23, FontWeight.SemiBold).copy(letterSpacing = (-0.2).sp, lineBreak = LineBreak.Heading)
    val smallTitle = title.copy(fontSize = 18.sp, lineHeight = 21.sp)
    val body = style(16, 20, FontWeight.Medium)
    val detail = style(14, 18, FontWeight.Normal)
    /** A step's name on the timer; lines of even length keep clear of the ring */
    val name = style(14, 16, FontWeight.Medium).copy(lineBreak = LineBreak.Heading)
    val label = style(13, 16, FontWeight.Medium)

    /** The timer: digits of equal width, so nothing moves as it counts */
    fun number(size: Int) = style(size, size, FontWeight.Medium).copy(letterSpacing = (-1).sp, fontFeatureSettings = "tnum")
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
    typography = Typography(defaultFontFamily = Figtree),
    content = content,
)

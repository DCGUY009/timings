package online.timings.watch.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnItemScope
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight

/**
 * What a [ListScreen] is made of. Like the website: plain rows, quiet labels and
 * at most one filled button, so it is clear what to do. Everything shrinks
 * towards the edge of the round screen, which would otherwise cut it off.
 */
class ListContent(private val list: TransformingLazyColumnScope, private val spec: TransformationSpec) {
    /** What the screen is about, with a line of detail */
    fun title(text: String, detail: String? = null, key: Any? = null, onClick: (() -> Unit)? = null) = custom(key) { modifier ->
        Column(
            modifier.clip(RoundedCornerShape(20.dp)).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                .padding(horizontal = 14.dp, vertical = 6.dp),
            Arrangement.spacedBy(3.dp),
            Alignment.CenterHorizontally,
        ) {
            Text(text, Modifier.semantics { heading() }, Palette.ink, style = if (isSmallWatch()) Type.smallTitle else Type.title, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
            detail?.let { Text(it, color = Palette.ink3, style = Type.detail, textAlign = TextAlign.Center) }
        }
    }

    /** Names the rows below it */
    fun section(text: String) = custom { modifier ->
        Text(text, modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 4.dp).semantics { heading() }, Palette.ink3, style = Type.label)
    }

    /** The one thing to do here. Not [filled]: a way out. */
    fun action(label: String, enabled: Boolean = true, filled: Boolean = true, key: Any? = null, onClick: () -> Unit) = custom(key) { modifier ->
        Button(
            onClick = onClick,
            modifier = modifier.padding(horizontal = 28.dp, vertical = 4.dp).height(48.dp),
            enabled = enabled,
            colors = if (filled) ButtonDefaults.buttonColors() else ButtonDefaults.childButtonColors(contentColor = Palette.ink2),
            contentPadding = PaddingValues(horizontal = 12.dp),
        ) { Text(label, Modifier.fillMaxWidth(), style = Type.body, textAlign = TextAlign.Center, maxLines = 1) }
    }

    fun row(
        title: String,
        detail: String? = null,
        /** Coloured like the timer: work or rest */
        dot: Color? = null,
        color: Color = Palette.ink,
        enabled: Boolean = true,
        key: Any? = null,
        onClick: (() -> Unit)? = null,
    ) = custom(key) { modifier ->
        val tappable = if (onClick != null) Modifier.clickable(enabled, onClick = onClick).heightIn(min = 52.dp) else Modifier
        Row(
            modifier.clip(RoundedCornerShape(18.dp)).then(tappable).padding(horizontal = 16.dp, vertical = 5.dp),
            Arrangement.spacedBy(10.dp),
            if (dot != null) Alignment.Top else Alignment.CenterVertically,
        ) {
            dot?.let { Box(Modifier.padding(top = 7.dp).size(7.dp).background(it, CircleShape)) }
            Column(Modifier.weight(1f)) {
                // With a dot the row is there to be read in full, otherwise to be found quickly
                Text(title, color = color, style = Type.body, maxLines = if (dot != null) Int.MAX_VALUE else 1, overflow = TextOverflow.Ellipsis)
                detail?.let { Text(it, color = Palette.ink3, style = Type.detail, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        }
    }

    /** A name and its value, side by side */
    fun fact(label: String, value: String) = custom { modifier ->
        Row(modifier.padding(horizontal = 16.dp, vertical = 5.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Text(label, color = Palette.ink2, style = Type.detail)
            Text(value, color = Palette.ink, style = Type.body)
        }
    }

    fun text(text: String, color: Color = Palette.ink2) = custom { modifier ->
        Text(text, modifier.padding(horizontal = 16.dp, vertical = 4.dp), color, style = Type.detail, textAlign = TextAlign.Center)
    }

    fun custom(key: Any? = null, content: @Composable (Modifier) -> Unit) = list.item(key) { content(shrinking()) }

    private fun TransformingLazyColumnItemScope.shrinking() = Modifier
        .fillMaxWidth()
        .transformedHeight(this, spec)
        .graphicsLayer { with(spec) { applyContainerTransformation(scrollProgress) } }
}

/** 40 mm, or the like */
@Composable
fun isSmallWatch() = LocalConfiguration.current.screenWidthDp < 210

@Composable
fun ListScreen(content: ListContent.() -> Unit) {
    val state = rememberTransformingLazyColumnState()
    val spec = rememberTransformationSpec()
    val height = LocalConfiguration.current.screenHeightDp
    // Starts just below the clock, and the last row can be scrolled to where the screen is wide
    val padding = PaddingValues(start = 10.dp, end = 10.dp, top = (height * if (isSmallWatch()) 0.14f else 0.17f).dp, bottom = (height * 0.28f).dp)
    ScreenScaffold(state, contentPadding = padding) {
        TransformingLazyColumn(state = state, contentPadding = it, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            ListContent(this, spec).content()
        }
    }
}

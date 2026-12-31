package online.timings.watch.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonColors
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight

/** Rows for [ListScreen]. Headers and buttons shrink towards the edge of the screen; plain text would be cut off. */
class ListContent(private val list: TransformingLazyColumnScope, private val spec: TransformationSpec) {
    fun header(text: String) = list.item {
        ListHeader(Modifier.fillMaxWidth().transformedHeight(this, spec), transformation = SurfaceTransformation(spec)) {
            Text(text, textAlign = TextAlign.Center)
        }
    }

    fun button(
        label: String,
        secondary: String? = null,
        filled: Boolean = false,
        enabled: Boolean = true,
        key: Any? = null,
        onClick: () -> Unit,
    ) = list.item(key) {
        val colors: ButtonColors = if (filled) ButtonDefaults.buttonColors() else ButtonDefaults.filledTonalButtonColors()
        Button(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().transformedHeight(this, spec),
            enabled = enabled,
            colors = colors,
            transformation = SurfaceTransformation(spec),
            secondaryLabel = secondary?.let { { Text(it, maxLines = 2, overflow = TextOverflow.Ellipsis) } },
            label = { Text(label, maxLines = 2, overflow = TextOverflow.Ellipsis) },
        )
    }

    fun text(text: String, color: Color? = null) = list.item {
        Text(
            text,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 2.dp),
            style = MaterialTheme.typography.bodyMedium,
            color = color ?: MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }

    fun custom(content: @Composable (Modifier) -> Unit) = list.item { content(Modifier.fillMaxWidth()) }
}

@Composable
fun ListScreen(content: ListContent.() -> Unit) {
    val state = rememberTransformingLazyColumnState()
    val spec = rememberTransformationSpec()
    ScreenScaffold(state) { padding ->
        TransformingLazyColumn(state = state, contentPadding = padding) {
            ListContent(this, spec).content()
        }
    }
}

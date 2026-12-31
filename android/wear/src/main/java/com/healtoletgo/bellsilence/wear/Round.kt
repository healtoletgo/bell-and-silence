// What a round screen needs: nothing cut by its edge at rest, and words that are never half a line.
package com.healtoletgo.bellsilence.wear

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * How small a box, `w` by `h`, centred `dx`, `dy` from the centre of a circle of radius `r`, must be to lie
 * inside it (1: as it is).
 */
fun fitInCircle(w: Float, h: Float, dy: Float, r: Float): Float {
    val a = (w * w + h * h) / 4
    val b = abs(dy) * h
    val c = dy * dy - r * r
    if (a <= 0) return 1f
    val under = b * b - 4 * a * c
    return if (under <= 0) 0f else ((-b + sqrt(under)) / (2 * a)).coerceIn(0f, 1f)
}

/** Under this a list's row is not drawn: it is past the edge, and would be cut or unreadable. */
private const val SMALLEST = 0.7f

/**
 * A list's row on a round screen: smaller toward the edge, so all of it is inside; gone when it would have
 * to be too small. With `clock`, gone under the time of day too.
 */
@Composable
fun Modifier.fitRound(clock: Boolean = true): Modifier {
    val d = with(LocalDensity.current) { LocalConfiguration.current.screenWidthDp.dp.toPx() }
    var scale by remember { mutableFloatStateOf(1f) }
    return onGloballyPositioned {
        val h = it.size.height.toFloat()
        val middle = it.positionInRoot().y + h / 2
        val s = fitInCircle(it.size.width.toFloat(), h, middle - d / 2, d / 2 * 0.97f)
        scale = if (s < SMALLEST || (clock && middle - h * s / 2 < d * 0.095f)) 0f else s
    }.graphicsLayer {
        scaleX = scale
        scaleY = scale
        alpha = if (scale == 0f) 0f else 1f
    }
}

/** The first line of each page: each begins with the last line of the one before. */
fun pages(lines: Int, fit: Int): List<Int> {
    if (lines <= fit) return listOf(0)
    val step = maxOf(1, fit - 1)
    return generateSequence(0) { it + step }.takeWhile { it + fit < lines }.toList() + (lines - fit)
}

/**
 * A passage: as large as fits, down to 12 sp; past that it turns by whole lines, fading where there is
 * more, `progress` (0..1 of its time) saying which page.
 */
@Composable
fun Words(text: String, progress: Float, modifier: Modifier) {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(modifier, Alignment.Center) {
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        val set = remember(text, width, height) {
            fun at(size: Int) = measurer.measure(
                text,
                TextStyle(
                    color = Sky.ink, fontFamily = Sky.head, fontSize = size.sp, textAlign = TextAlign.Center,
                    lineHeight = (size * 1.25f).sp,
                    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
                ),
                constraints = Constraints.fixedWidth(width),
            )
            (17 downTo 13).asSequence().map(::at).firstOrNull { it.size.height <= height } ?: at(12)
        }
        val line = set.getLineBottom(0) - set.getLineTop(0)
        val fit = maxOf(1, (height / line).toInt())
        val starts = pages(set.lineCount, fit)
        val first = starts[(progress * starts.size).toInt().coerceIn(0, starts.size - 1)]
        val last = minOf(set.lineCount, first + fit) - 1
        val shown = set.getLineBottom(last) - set.getLineTop(first)
        Canvas(
            Modifier.fillMaxWidth().height(with(density) { shown.toDp() })
                .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                .semantics { contentDescription = text },
        ) {
            clipRect { drawText(set, topLeft = Offset(0f, -set.getLineTop(first))) }
            fun fade(top: Float, clear: Boolean) = drawRect(
                Brush.verticalGradient(
                    if (clear) listOf(Color.Transparent, Color.Black) else listOf(Color.Black, Color.Transparent),
                    startY = top, endY = top + line * 0.8f,
                ),
                Offset(0f, top), Size(size.width, line * 0.8f), blendMode = BlendMode.DstIn,
            )
            if (first > 0) fade(0f, true)
            if (last < set.lineCount - 1) fade(size.height - line * 0.8f, false)
        }
    }
}

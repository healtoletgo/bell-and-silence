// The app's look, Sky at night (src/styles.css, src/mark.ts): its colours, its typefaces, the mark, and
// the player's picture, which fades to black at the rim.
package com.healtoletgo.bellsilence.wear

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.core.graphics.PathParser
import kotlin.math.cos
import kotlin.math.sin

object Sky {
    val ink = Color(0xFFEEF1F8)
    val muted = Color(0xFFA9B2CB)
    val accent = Color(0xFFF6C65E)
    val sun = Color(0xFFFFC24A)
    val cream = Color(0xFFFFF4D6)
    val onCream = Color(0xFF1F1A10)

    /** Alegreya and Alegreya Sans, from the app's own files (scripts/watch-fonts.py). */
    val head = FontFamily(Font(R.font.alegreya_400), Font(R.font.alegreya_500, FontWeight.Medium))
    val body = FontFamily(Font(R.font.alegreya_sans_400), Font(R.font.alegreya_sans_500, FontWeight.Medium))

    /** src/mark.ts: the bowl, in a 100 × 72 box, and the sun over it (cx 50, cy 13, r 12). */
    const val BOWL = "M8 34H92A42 38 0 0 1 8 34Z"

    /** The arc begins at the lower left and goes over the top (degrees, clockwise from 3 o'clock). */
    const val FROM = 140f
    const val SWEEP = 260f
}

@Composable
fun Mark(modifier: Modifier) {
    Canvas(modifier) {
        scale(size.width / 100f, pivot = Offset.Zero) {
            drawCircle(Sky.sun, 12f, Offset(50f, 13f))
            drawPath(PathParser.createPathFromPathData(Sky.BOWL).asComposePath(), Sky.ink)
        }
    }
}

private fun DrawScope.radius() = size.width / 2 * 0.89f

/** Where `p` (0..1 of the practice) lies on the arc. */
private fun DrawScope.on(p: Float): Offset {
    val a = Math.toRadians((Sky.FROM + Sky.SWEEP * p.coerceIn(0f, 1f)).toDouble())
    return center + Offset(radius() * cos(a).toFloat(), radius() * sin(a).toFloat())
}

private fun DrawScope.arc(colour: Color, width: Float) {
    val r = radius()
    drawArc(
        colour, Sky.FROM, Sky.SWEEP, false,
        topLeft = center - Offset(r, r), size = Size(2 * r, 2 * r), style = Stroke(width, cap = StrokeCap.Round),
    )
}

/** Night sky and hills, fading to black at the rim; the arc with its bells and the sun where the practice is; the breath. */
@Composable
fun Picture(progress: Float, bells: List<Float>, breath: Float?) {
    Canvas(Modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        drawRect(Color.Black)
        drawRect(Brush.verticalGradient(listOf(Color(0xFF0B1022), Color(0xFF2A3358))))
        fun hills(top: Float, rise: Float, colour: Color) = drawPath(Path().apply {
            moveTo(0f, h * top)
            cubicTo(w * 0.25f, h * (top - rise), w * 0.45f, h * (top + rise), w * 0.7f, h * top)
            cubicTo(w * 0.85f, h * (top - rise / 2), w * 0.95f, h * top, w, h * (top - rise / 3))
            lineTo(w, h)
            lineTo(0f, h)
            close()
        }, colour)
        hills(0.70f, 0.07f, Color(0xFF222F40))
        hills(0.80f, 0.05f, Color(0xFF141C28))
        drawRect(Brush.radialGradient(0.72f to Color.Transparent, 1f to Color.Black, center = center, radius = w / 2))
        if (breath != null) drawCircle(Sky.cream.copy(alpha = 0.14f), w * (0.16f + 0.2f * breath), center)
        arc(Color.White.copy(alpha = 0.55f), w * 0.006f)
        for (b in bells) drawCircle(Sky.sun, w * 0.014f, on(b))
        drawCircle(Sky.cream, w * 0.036f, on(progress))
    }
}

/** Ambient: black, a thin arc and where the practice is on it; few pixels lit. */
@Composable
fun Dimmed(progress: Float) {
    Canvas(Modifier.fillMaxSize()) {
        drawRect(Color.Black)
        arc(Color(0xFF777777), 1.5f)
        drawCircle(Color(0xFFBBBBBB), size.width * 0.02f, on(progress), style = Stroke(2f))
    }
}

/** A practice as a line with its bells on it. */
@Composable
fun BellLine(bells: List<Float>, modifier: Modifier) {
    Canvas(modifier) {
        val r = size.height / 2
        drawLine(Sky.muted, Offset(r, r), Offset(size.width - r, r), size.height / 6)
        for (b in bells) drawCircle(Sky.sun, r * 0.8f, Offset(r + (size.width - 2 * r) * b.coerceIn(0f, 1f), r))
    }
}

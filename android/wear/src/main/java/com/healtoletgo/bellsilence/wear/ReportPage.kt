package com.healtoletgo.bellsilence.wear

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import java.time.Instant

@Composable
private fun Code(address: String) {
    // a square that fits inside the round screen
    val side = (LocalConfiguration.current.screenWidthDp * 0.68f).dp
    // margin 2: the white around it a camera needs
    val bits = remember(address) {
        QRCodeWriter().encode(address, BarcodeFormat.QR_CODE, 0, 0, mapOf(com.google.zxing.EncodeHintType.MARGIN to 2))
    }
    Canvas(Modifier.size(side)) {
        drawRect(Color.White)
        val one = size.width / bits.width
        for (y in 0 until bits.height) for (x in 0 until bits.width) {
            if (bits[x, y]) drawRect(Color.Black, Offset(x * one, y * one), Size(one + 0.5f, one + 0.5f))
        }
    }
}

@Composable
fun ReportPage(app: App) {
    var phone by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(Unit) { app.link.connected { phone = it } }
    val words = Problems.shown.joinToString("\n")
    val about = remember { "Build: ${app.link.build()}\nOn: ${app.link.device()}\nAt: ${Instant.now()}" }
    val (address, cut) = issueUrl(words, about)
    val state = rememberTransformingLazyColumnState()
    ScreenScaffold(state) { padding ->
        TransformingLazyColumn(state = state, contentPadding = padding) {
            item { Said("Report") }
            if (phone == true) item { Said("Sent to your phone.") }
            if (phone == false && words.isNotEmpty()) {
                item { Box(Modifier.fillMaxWidth(), Alignment.Center) { Code(address) } }
                if (cut) item { Said("The error's details were cut to fit.") }
            }
            item { Said("$words\n\n$about") }
            item { Said(Problems.details()) }
        }
    }
}

@Composable
private fun Said(text: String) =
    Text(text, Modifier.fillMaxWidth(), color = Sky.ink, fontSize = 12.sp, textAlign = TextAlign.Center)

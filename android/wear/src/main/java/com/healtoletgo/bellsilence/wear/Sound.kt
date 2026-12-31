// A bell, heard from the watch and felt on the wrist.
package com.healtoletgo.bellsilence.wear

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.pow

/** A mono 16-bit WAV's rate and samples, as watch-sound.ts writes them; throws on anything else. */
fun wavOf(bytes: ByteArray): Pair<Int, ByteArray> {
    val b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    require(bytes.size > 44 && String(bytes, 0, 4) == "RIFF" && String(bytes, 8, 4) == "WAVE") { "not a WAV file" }
    var at = 12
    var rate = 0
    while (at + 8 <= bytes.size) {
        val name = String(bytes, at, 4)
        val size = b.getInt(at + 4)
        require(size >= 0 && at + 8L + size <= bytes.size) { "a WAV cut short at its $name chunk" }
        if (name == "fmt ") {
            require(b.getShort(at + 8).toInt() == 1 && b.getShort(at + 10).toInt() == 1 && b.getShort(at + 22).toInt() == 16) {
                "a WAV that is not mono 16-bit PCM"
            }
            rate = b.getInt(at + 12)
        }
        if (name == "data") {
            require(rate > 0 && size > 0) { "a WAV with no format or no sound" }
            return rate to bytes.copyOfRange(at + 8, at + 8 + size)
        }
        at += 8 + size + (size and 1)
    }
    throw IllegalArgumentException("a WAV with no data chunk")
}

class Sound(private val context: Context) {
    private val tracks = HashMap<String, AudioTrack>()
    private val vibrator = context.getSystemService(VibratorManager::class.java).defaultVibrator
    private val main = Handler(Looper.getMainLooper())
    private val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    /** Ready the sounds a practice needs, so each plays on its time. */
    fun prepare(keys: Set<String>) {
        for (k in keys) if (k !in tracks) {
            try {
                val (rate, pcm) = wavOf(context.assets.open("bells/$k.wav").use { it.readBytes() })
                val track = AudioTrack.Builder()
                    .setAudioAttributes(attributes)
                    .setAudioFormat(
                        AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
                    )
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(pcm.size)
                    .build()
                val wrote = track.write(pcm, 0, pcm.size)
                if (wrote != pcm.size) {
                    track.release()
                    throw IOException("the audio took $wrote of ${pcm.size} bytes")
                }
                tracks[k] = track
            } catch (e: Exception) {
                Problems.add("open a bell's sound", e)
            }
        }
    }

    fun strike(bell: Bell) {
        feel()
        prepare(setOf(bell.bell))
        // one that could not be opened has been said
        val track = tracks[bell.bell] ?: return
        try {
            // from its start again, if it was struck before
            if (track.playState != AudioTrack.PLAYSTATE_STOPPED) track.stop()
            check(track.reloadStaticData() == AudioTrack.SUCCESS) { "the sound could not be rewound" }
            val gain = 10.0.pow(minOf(0.0, bell.force) / 20).toFloat()
            check(track.setVolume(gain) == AudioTrack.SUCCESS) { "its loudness $gain was refused" }
            track.play()
            main.postDelayed({
                // still this strike's track, and nothing has come out of it
                if (tracks[bell.bell] === track && track.playState == AudioTrack.PLAYSTATE_PLAYING && track.playbackHeadPosition == 0)
                    Problems.add("sound a bell", IllegalStateException("the sound did not start within 1 s"))
            }, 1000)
        } catch (e: IllegalStateException) {
            Problems.add("sound a bell", e)
        }
    }

    private fun feel() {
        try {
            check(vibrator.hasVibrator()) { "this watch has no vibrator" }
            vibrator.vibrate(
                VibrationEffect.createOneShot(120, VibrationEffect.DEFAULT_AMPLITUDE),
                VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM),
            )
        } catch (e: RuntimeException) {
            Problems.add("feel a bell", e)
        }
    }

    /** Why a bell would not be heard, said before Play; null when it can be. */
    fun unheard(): String? {
        val audio = context.getSystemService(AudioManager::class.java)
        return when {
            audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).none { it.type != AudioDeviceInfo.TYPE_TELEPHONY } ->
                "This watch has no speaker. Bells are felt only."
            audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0 -> "Volume is off. Bells are felt only."
            else -> null
        }
    }

    fun hush() {
        tracks.values.forEach { it.pause() }
    }

    fun release() {
        main.removeCallbacksAndMessages(null)
        tracks.values.forEach { it.release() }
        tracks.clear()
    }
}

// What went wrong, in one place: said on the screen until dismissed, and kept with its whole stack.
package com.healtoletgo.bellsilence.wear

import android.util.Log
import androidx.compose.runtime.mutableStateListOf
import java.io.File
import java.io.IOException

object Problems {
    val shown = mutableStateListOf<String>()
    private var file: File? = null

    fun open(dir: File) {
        val f = File(dir, "problems.txt")
        file = f
        try {
            if (f.exists()) shown.addAll(f.readLines().filter { it.startsWith(SHOWN) }.map { it.removePrefix(SHOWN) })
        } catch (e: IOException) {
            add("read the earlier problems", e)
        }
    }

    /** "Could not <doing>: <reason>." */
    fun add(doing: String, cause: Throwable) =
        say("Could not $doing: ${(cause.message ?: cause.javaClass.simpleName).trimEnd('.', ' ')}.", cause)

    fun say(message: String, cause: Throwable? = null) {
        Log.e("bellsilence", message, cause)
        // one that gets worse replaces what it said before
        if (message.startsWith("Could not strike")) shown.removeAll { kind(it) == kind(message) }
        if (message !in shown) shown.add(message)
        save(cause?.stackTraceToString())
    }

    /** A sentence without its count of bells, so one count replaces another. */
    private fun kind(message: String) = message.substringBefore(':').replace(Regex("\\d+ bells?"), "bells")

    fun dismiss() {
        shown.clear()
        save(null)
    }

    private fun save(stack: String?) {
        val f = file ?: return
        try {
            val stacks = if (shown.isEmpty()) "" else (if (f.exists()) f.readLines().filterNot { it.startsWith(SHOWN) } else emptyList())
                .plus(stack?.trimEnd()?.lines() ?: emptyList()).takeLast(200).joinToString("\n")
            f.writeText(shown.joinToString("") { "$SHOWN$it\n" } + stacks)
        } catch (e: IOException) {
            // the problem list itself cannot be kept: said on the screen and in the system log
            Log.e("bellsilence", "could not keep the problems", e)
            shown.add("Could not keep the problems: ${e.message}.")
        }
    }

    private const val SHOWN = "> "
}

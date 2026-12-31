// The ended sessions, to the phone one at a time, oldest first: the next goes once the phone has
// deleted the last (it keeps a session before it deletes it). Pure, so it is tested without a phone.
package com.healtoletgo.bellsilence.wear

import java.io.File
import java.io.IOException
import org.json.JSONObject

/** The Data Layer, as far as the outbox needs it. */
interface Items {
    fun exists(path: String): Boolean
    fun put(path: String, bytes: ByteArray)
}

class Outbox(private val dir: File, private val items: Items) {
    private val sent = File(dir, "sent")
    private val ended = File(dir, "ended")

    /** Throws when the Data Layer or a file fails: the session stays, and is tried at the next sync. */
    @Synchronized
    fun send() {
        if (sent.exists()) {
            val name = sent.readText()
            val file = File(ended, name)
            if (file.exists()) {
                // still waiting for the phone
                if (items.exists(path(file))) return
                delete(file)
            }
            delete(sent)
        }
        val next = ended.listFiles { f -> f.name.endsWith(".json") }?.minByOrNull { it.name } ?: return
        items.put(path(next), next.readBytes())
        sent.writeText(next.name)
    }

    private fun path(file: File) = "/session/" + JSONObject(file.readText()).getString("id")

    private fun delete(file: File) {
        if (!file.delete()) throw IOException("could not delete ${file.name}")
    }
}

// What waits for the phone. Ended sessions go one at a time, oldest first: one is let go only when the
// phone's deletion of it is seen (it keeps a session before it deletes it), and one gone from the Data
// Layer unseen is sent again (the phone merges by id). Failures go until the Data Layer has them. Pure,
// so it is tested without a phone.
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
            val file = File(ended, sent.readText())
            if (file.exists()) {
                // still waiting for the phone; else gone without the phone's deletion being seen
                if (!items.exists(path(file))) items.put(path(file), file.readBytes())
                return
            }
            delete(sent)
        }
        val next = ended.listFiles { f -> f.name.endsWith(".json") }?.minByOrNull { it.name } ?: return
        items.put(path(next), next.readBytes())
        sent.writeText(next.name)
    }

    /** The phone deleted session `id`'s item: it has it. */
    @Synchronized
    fun took(id: String) {
        ended.listFiles { f -> f.name.endsWith("-$id.json") }?.forEach(::delete)
    }

    private fun path(file: File) = "/session/" + JSONObject(file.readText()).getString("id")

    private fun delete(file: File) {
        if (!file.delete()) throw IOException("could not delete ${file.name}")
    }
}

/** Failures not yet in the Data Layer: kept at once (the app may be ending), and sent until it has them. */
class Unsent(dir: File) {
    private val folder = File(dir, "unsent")

    private fun waiting() = folder.listFiles { f -> f.name.endsWith(".json") }?.sortedBy { it.name } ?: emptyList()

    @Synchronized
    fun keep(report: String, at: Long) {
        if (!folder.isDirectory && !folder.mkdirs()) throw IOException("could not make ${folder.path}")
        // the newest are kept: a failure that repeats must not fill the watch
        waiting().dropLast(MOST - 1).forEach { if (!it.delete()) throw IOException("could not delete ${it.name}") }
        var when_ = at
        while (File(folder, "%015d.json".format(when_)).exists()) when_++
        File(folder, "%015d.json".format(when_)).writeText(report)
    }

    /** Throws when the Data Layer or a file fails: what is left is tried again. */
    @Synchronized
    fun send(items: Items) {
        for (f in waiting()) {
            items.put("/problem/${f.name.removeSuffix(".json").toLong()}", f.readBytes())
            if (!f.delete()) throw IOException("could not delete ${f.name}")
        }
    }

    val isEmpty: Boolean @Synchronized get() = waiting().isEmpty()

    private companion object {
        const val MOST = 20
    }
}

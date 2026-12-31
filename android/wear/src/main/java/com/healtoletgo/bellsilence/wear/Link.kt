// The watch's end of the Data Layer (docs/design/wear.md, "What travels"): the phone's catalog and
// bells in, ended sessions and failures out. All work is on one thread of its own.
package com.healtoletgo.bellsilence.wear

import android.net.Uri
import android.os.Build
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

class Link(private val app: App) : Items {
    private val thread = Executors.newSingleThreadExecutor()
    private val data = Wearable.getDataClient(app)
    private val outbox = Outbox(app.filesDir, this)
    private val unsent = Unsent(app.filesDir)

    private fun <T> wait(task: com.google.android.gms.tasks.Task<T>): T = Tasks.await(task, 30, TimeUnit.SECONDS)

    /** Take what the phone has sent, and send what waits. */
    fun sync() = thread.execute {
        problems()
        try {
            take()
            outbox.send()
        } catch (e: Exception) {
            // Google's services absent or a transfer that failed: said here, and tried at the next sync
            Problems.add("reach your phone", e)
        }
    }

    private fun <T> items(path: String, prefix: Boolean, read: (List<DataItem>) -> T): T {
        val found = wait(data.getDataItems(Uri.parse("wear://*$path"), if (prefix) 1 else 0))
        try {
            return read(found.toList())
        } finally {
            found.release()
        }
    }

    private fun asset(item: DataItem, name: String): ByteArray {
        val asset = item.assets[name] ?: throw IOException("${item.uri.path} has no $name")
        val from = Asset.createFromRef(asset.id)
        return wait(data.getFdForAsset(from)).inputStream.use { it.readBytes() }
    }

    private fun take() {
        // the bells first: a catalog is never shown before its sounds
        items("/bell/", true) { found ->
            for (item in found) {
                val key = item.uri.lastPathSegment ?: continue
                val file = File(app.filesDir, "bells/$key.wav")
                if (!key.matches(Regex("[0-9a-z]+")) || file.exists()) continue
                val bytes = asset(item, "wav")
                wavOf(bytes)
                put(file, bytes)
            }
        }
        items("/catalog", false) { found ->
            val item = found.firstOrNull() ?: return@items
            val bytes = asset(item, "json")
            // read whole before it replaces the one there
            val library = Library.parse(bytes.decodeToString())
            put(File(app.filesDir, "catalog.json"), bytes)
            app.library = library
        }
    }

    private fun put(file: File, bytes: ByteArray) {
        val dir = file.parentFile!!
        if (!dir.isDirectory && !dir.mkdirs()) throw IOException("could not make ${dir.path}")
        val tmp = File(file.path + ".tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(file)) throw IOException("could not rename ${tmp.name} to ${file.name}")
    }

    override fun exists(path: String) = items(path, false) { it.isNotEmpty() }

    override fun put(path: String, bytes: ByteArray) {
        wait(data.putDataItem(PutDataRequest.create(path).setData(bytes).setUrgent()))
    }

    /** A failure to the phone, which cleans it and reports it. Kept here until the Data Layer has it. */
    fun problem(message: String, stack: String) {
        try {
            val (doing, error) = message.removePrefix("Could not ").split(": ", limit = 2).let {
                it[0] to it.getOrElse(1) { "" }
            }
            val report = JSONObject()
                .put("doing", "$doing on your watch").put("error", error.trimEnd('.')).put("trace", stack)
                .put("build", build()).put("device", device())
            // on this thread: after an uncaught error there is no later
            unsent.keep(report.toString(), System.currentTimeMillis())
        } catch (e: Exception) {
            // not through Problems: that would come back here. It stays on the watch, to be reported there
            Log.e("bellsilence", "could not keep a failure for the phone", e)
        }
        thread.execute(::problems)
    }

    /** The phone deleted a session's item. */
    fun took(id: String) = thread.execute {
        try {
            outbox.took(id)
        } catch (e: IOException) {
            Problems.add("let go of a sent session", e)
        }
    }

    private fun problems() {
        try {
            unsent.send(this)
        } catch (e: Exception) {
            // not through Problems, as above; they wait for the next sync
            Log.e("bellsilence", "could not send a failure to the phone", e)
        }
    }

    /** Whether a phone is connected and every failure is on its way to it (false when it cannot be told, and said). */
    fun connected(answer: (Boolean) -> Unit) = thread.execute {
        problems()
        val phone = try {
            unsent.isEmpty && wait(Wearable.getNodeClient(app).connectedNodes).isNotEmpty()
        } catch (e: Exception) {
            Log.w("bellsilence", "could not ask for a connected phone", e)
            false
        }
        app.mainExecutor.execute { answer(phone) }
    }

    fun build(): String = app.packageManager.getPackageInfo(app.packageName, 0).let { "${it.versionName} (${it.longVersionCode})" }

    fun device(): String = "${Build.MANUFACTURER} ${Build.MODEL}, Wear OS on Android ${Build.VERSION.RELEASE}"
}

// What the phone does, done on the watch itself, so the watch's end is tried with no phone:
//   am broadcast -n <app>/com.healtoletgo.bellsilence.wear.PretendPhone --es do catalog|took|list
// catalog: puts files/pretend/catalog.json and files/pretend/*.wav where a phone would; took: deletes
// the sessions, as a phone does once it has kept them; list: logs what is in the Data Layer.
package com.healtoletgo.bellsilence.wear

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import java.io.File
import kotlin.concurrent.thread

class PretendPhone : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        thread {
            try {
                val data = Wearable.getDataClient(context)
                fun put(path: String, name: String, file: File) {
                    val request = PutDataRequest.create(path).setUrgent()
                    request.putAsset(name, Asset.createFromBytes(file.readBytes()))
                    Tasks.await(data.putDataItem(request))
                }
                val dir = File(context.filesDir, "pretend")
                when (intent.getStringExtra("do")) {
                    "catalog" -> {
                        for (f in dir.listFiles()!!.filter { it.extension == "wav" }) put("/bell/${f.nameWithoutExtension}", "wav", f)
                        put("/catalog", "json", File(dir, "catalog.json"))
                    }
                    "took" -> Tasks.await(data.deleteDataItems(Uri.parse("wear://*/session/"), 1))
                }
                val found = Tasks.await(data.dataItems)
                for (item in found) Log.i("pretend", "${item.uri.path} ${item.data?.decodeToString()?.take(300) ?: ""}")
                Log.i("pretend", "${found.count} items")
                found.release()
            } catch (e: Exception) {
                Log.e("pretend", "could not stand in for the phone", e)
            } finally {
                pending.finish()
            }
        }
    }
}

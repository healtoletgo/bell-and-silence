package com.healtoletgo.bellsilence.wear

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.WearableListenerService

/** Something changed in the Data Layer, with the app open or not: look again. */
class LinkService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        val link = (application as App).link
        for (event in events) {
            val path = event.dataItem.uri.path ?: continue
            if (event.type == DataEvent.TYPE_DELETED && path.startsWith("/session/")) link.took(path.removePrefix("/session/"))
        }
        link.sync()
    }
}

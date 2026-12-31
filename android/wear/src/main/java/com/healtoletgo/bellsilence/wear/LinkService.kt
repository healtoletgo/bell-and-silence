package com.healtoletgo.bellsilence.wear

import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.WearableListenerService

/** Something changed in the Data Layer, with the app open or not: look again. */
class LinkService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) = (application as App).link.sync()
}

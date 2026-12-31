package com.healtoletgo.bellsilence.wear

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.os.BatteryManager
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.wear.phone.interactions.PhoneTypeHelper
import java.io.File

class App : Application() {
    lateinit var records: Records
        private set
    lateinit var link: Link
        private set

    /** the built-in catalog, until the phone's replaces it */
    var library by mutableStateOf(Library(emptyList()))

    /** what Home says about where sessions go, when they go nowhere */
    var note: String? = null
        private set

    override fun onCreate() {
        super.onCreate()
        Problems.open(filesDir)
        // a crash is kept with its stack, to be shown and reported at the next launch
        val crash = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            Problems.add("keep the app running", e)
            crash?.uncaughtException(thread, e)
        }
        records = Records(filesDir, Problems::add)
        link = Link(this)
        Problems.sent = link::problem
        // one left open ends, interrupted, before any other begins
        if (records.endOpen(System.currentTimeMillis())) sayWhyClosed()
        library = load()
        if (PhoneTypeHelper.getPhoneDeviceType(this) == PhoneTypeHelper.DEVICE_TYPE_IOS) {
            note = "Sessions on this watch are not sent to an iPhone."
        }
        link.sync()
    }

    /** A session was open: the app was closed while it played, and Android says how. */
    private fun sayWhyClosed() {
        val exit = getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(null, 0, 1).firstOrNull()
        val why = exit?.let { closed(it.reason) } ?: "Android does not say why"
        Problems.say(
            "Could not finish a practice: the watch closed the app ($why).",
            IllegalStateException("exit reason ${exit?.reason}, status ${exit?.status}: ${exit?.description}"),
        )
    }

    private val levels get() = getSharedPreferences("battery", MODE_PRIVATE)
    private fun level() = getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

    fun sitBegan() = levels.edit().putInt("began", level()).apply()

    fun sitEnded(played: Double) =
        levels.edit().putString("last", "${levels.getInt("began", -1)}% to ${level()}% in ${Math.round(played / 60)} min").apply()

    /** For a report: the battery now, and over the last session. */
    fun battery(): String = "Battery: ${level()}%" + (levels.getString("last", null)?.let { "\nLast session: $it" } ?: "")

    private fun load(): Library {
        val sent = File(filesDir, "catalog.json")
        if (sent.exists()) {
            try {
                return Library.parse(sent.readText())
            } catch (e: Exception) {
                Problems.add("read your phone’s practices", e)
            }
        }
        return try {
            Library.parse(assets.open("catalog.json").use { it.readBytes().decodeToString() })
        } catch (e: Exception) {
            Problems.add("read the built-in practices", e)
            Library(emptyList())
        }
    }

    /** Each bell's due and struck times, a line each (read by scripts/wear-sit.ts). */
    val strikes: File get() = File(filesDir, "strikes.jsonl")
}

/** Why Android closed the app (ApplicationExitInfo's reasons), in words. */
fun closed(reason: Int): String = when (reason) {
    ApplicationExitInfo.REASON_LOW_MEMORY -> "it was short of memory"
    ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE -> "the app broke"
    ApplicationExitInfo.REASON_ANR -> "the app stopped answering"
    ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED -> "the app was stopped"
    ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "it used too much of the watch"
    ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "a permission changed"
    ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "the app was updated"
    ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE -> "the app was changed"
    else -> "Android gives reason $reason"
}

// Health Connect, behind the same calls as the iPhone's Apple Health (src/native-health.ts;
// DESIGN.md, "Health"): a plugin of its own, so the shell's other parts are not in it. A call resolves
// only when what it says was done is done; a failure is rejected with its words and whole trace.

package com.healtoletgo.bellsilence

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.feature.ExperimentalMindfulnessSessionApi
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.MindfulnessSessionRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Our own apps' records, the one tried by cable too: never read back as others'. */
private const val OURS = "com.healtoletgo.bellsilence"
private const val PROVIDER = "com.google.android.apps.healthdata"
private const val ASKED = "asked"

/** A refusal with a code the page knows. */
private class Refused(message: String, val code: String, cause: Throwable? = null) : Exception(message, cause)

@OptIn(ExperimentalMindfulnessSessionApi::class)
@CapacitorPlugin(name = "Health")
class HealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var asking: ActivityResultLauncher<Set<String>>
    private var waiting: PluginCall? = null

    private val write = HealthPermission.getWritePermission(MindfulnessSessionRecord::class)
    private val read = HealthPermission.getReadPermission(MindfulnessSessionRecord::class)
    private val history = HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY

    /** What is kept here: that we asked (Health Connect tells only what is granted), and the ids written of each session. */
    private val kept by lazy { context.getSharedPreferences("health", Context.MODE_PRIVATE) }

    override fun load() {
        asking = activity.registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { _ ->
            kept.edit().putBoolean(ASKED, true).apply()
            val call = waiting
            waiting = null
            if (call == null) Log.w("Health", "Health Connect answered a question no call is waiting for")
            else answering(call) { state() }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
    }

    /** `work`, off the main thread; its answer resolves the call, its failure rejects it. */
    private fun answering(call: PluginCall, work: suspend () -> JSObject?) {
        scope.launch {
            try {
                val got = work()
                if (got == null) call.resolve() else call.resolve(got)
            } catch (e: Exception) {
                call.reject(e.message ?: e.toString(), (e as? Refused)?.code, e, JSObject().put("trace", e.stackTraceToString()))
            }
        }
    }

    private fun status(): Int =
        // Health Connect does not work on Android 8 (nor in a work profile, which the SDK says itself)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) HealthConnectClient.SDK_UNAVAILABLE
        else HealthConnectClient.getSdkStatus(context, PROVIDER)

    private fun client(): HealthConnectClient {
        val s = status()
        if (s != HealthConnectClient.SDK_AVAILABLE) throw IllegalStateException("Health Connect is not available here (status $s)")
        return HealthConnectClient.getOrCreate(context)
    }

    private fun has(c: HealthConnectClient, feature: Int): Boolean =
        c.features.getFeatureStatus(feature) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

    private fun both(state: String): JSObject = JSObject().put("write", state).put("read", state)

    private suspend fun state(): JSObject {
        when (status()) {
            HealthConnectClient.SDK_UNAVAILABLE -> return both("unavailable")
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> return both("update")
        }
        val c = client()
        if (!has(c, HealthConnectFeatures.FEATURE_MINDFULNESS_SESSION)) return both("unavailable").put("why", "feature")
        val granted = c.permissionController.getGrantedPermissions()
        val asked = kept.getBoolean(ASKED, false)
        fun of(p: String) = if (p in granted) "on" else if (asked) "off" else "ask"
        return JSObject().put("write", of(write)).put("read", of(read)).put("history", history in granted)
    }

    @PluginMethod
    fun health(call: PluginCall) = answering(call) { state() }

    /** Health Connect's one sheet for writing, reading and history; Play's page where it must be installed or updated; with `open`, Health Connect itself. */
    @PluginMethod
    fun connectHealth(call: PluginCall) {
        activity.runOnUiThread {
            try {
                if (status() == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
                    activity.startActivity(
                        Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding"))
                            .setPackage("com.android.vending")
                    )
                    answering(call) { state() }
                } else if (call.getBoolean("open", false) == true) {
                    activity.startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
                    answering(call) { state() }
                } else {
                    if (waiting != null) throw IllegalStateException("Health Connect is already being asked")
                    val c = client()
                    val wanted = mutableSetOf(write, read)
                    if (has(c, HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY)) wanted.add(history)
                    waiting = call
                    asking.launch(wanted)
                }
            } catch (e: Exception) {
                waiting = null
                call.reject(e.message ?: e.toString(), null, e, JSObject().put("trace", e.stackTraceToString()))
            }
        }
    }

    private suspend fun allowedToWrite(c: HealthConnectClient) {
        if (write !in c.permissionController.getGrantedPermissions())
            throw Refused("Health Connect is not allowing sessions to be written", "off")
    }

    private fun sessionOf(call: PluginCall): String =
        call.getString("session")?.takeIf { it.isNotEmpty() } ?: throw IllegalArgumentException("no session is named")

    private fun record(id: String, start: Instant, end: Instant, about: JSObject?): MindfulnessSessionRecord {
        val zone = ZoneId.systemDefault().rules
        return MindfulnessSessionRecord(
            startTime = start,
            startZoneOffset = zone.getOffset(start),
            endTime = end,
            endZoneOffset = zone.getOffset(end),
            metadata = Metadata.activelyRecorded(
                device = Device(type = Device.TYPE_PHONE),
                clientRecordId = id,
                // a later write takes the place of the one there
                clientRecordVersion = System.currentTimeMillis(),
            ),
            mindfulnessSessionType = MindfulnessSessionRecord.MINDFULNESS_SESSION_TYPE_MEDITATION,
            title = about?.getString("name"),
            notes = about?.getString("notes"),
        )
    }

    private fun idsKey(session: String) = "ids:$session"

    /** A session's records, its whole set: these take the place of what was written of it ([]: it is gone). */
    @PluginMethod
    fun mindful(call: PluginCall) = answering(call) {
        val session = sessionOf(call)
        val list: JSArray = call.getArray("samples") ?: throw IllegalArgumentException("mindful: samples is not a list")
        val about = call.getObject("about")
        val records = (0 until list.length()).map { i ->
            val s = list.getJSONObject(i)
            val id = s.getString("id")
            val start = s.getLong("start")
            val end = s.getLong("end")
            require(id.isNotEmpty() && end > start) { "mindful: sample $i of ${list.length()} needs an id, a start and a later end (ms)" }
            record(id, Instant.ofEpochMilli(start), Instant.ofEpochMilli(end), about)
        }
        val c = client()
        allowedToWrite(c)
        val now = records.mapNotNull { it.metadata.clientRecordId }.toSet()
        val before = kept.getStringSet(idsKey(session), emptySet()).orEmpty()
        // kept before writing, so a failure half way leaves nothing we would not find again
        kept.edit().putStringSet(idsKey(session), HashSet(before + now)).apply()
        val gone = (before - now).toList()
        if (gone.isNotEmpty()) c.deleteRecords(MindfulnessSessionRecord::class, emptyList(), gone)
        if (records.isNotEmpty()) c.insertRecords(records)
        kept.edit().apply {
            if (now.isEmpty()) remove(idsKey(session)) else putStringSet(idsKey(session), HashSet(now))
        }.apply()
        null
    }

    /** Every record in a range, page by page. */
    private suspend fun all(c: HealthConnectClient, origin: Set<DataOrigin>): List<MindfulnessSessionRecord> {
        val found = mutableListOf<MindfulnessSessionRecord>()
        var page: String? = null
        do {
            val got = c.readRecords(
                ReadRecordsRequest(
                    MindfulnessSessionRecord::class,
                    TimeRangeFilter.between(Instant.EPOCH, Instant.now().plus(1, ChronoUnit.DAYS)),
                    dataOriginFilter = origin,
                    pageToken = page,
                )
            )
            found.addAll(got.records)
            page = got.pageToken
        } while (!page.isNullOrEmpty())
        return found
    }

    /** What a session says, said again on its records still in Health Connect; one deleted there stays deleted. */
    @PluginMethod
    fun mindfulAbout(call: PluginCall) = answering(call) {
        val session = sessionOf(call)
        val about = call.getObject("about")
        val ids = kept.getStringSet(idsKey(session), emptySet()).orEmpty()
        if (ids.isNotEmpty()) {
            val c = client()
            allowedToWrite(c)
            val still = try {
                all(c, setOf(DataOrigin(context.packageName))).filter { it.metadata.clientRecordId in ids }
            } catch (e: SecurityException) {
                // without it there is no telling what was deleted there, so nothing is written again
                throw Refused("Health Connect does not let our own records be read", "needs-read", e)
            }
            if (still.isNotEmpty())
                c.insertRecords(still.map { record(it.metadata.clientRecordId!!, it.startTime, it.endTime, about) })
        }
        null
    }

    private fun appName(app: String): String =
        try {
            val pm = context.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString()
        } catch (e: PackageManager.NameNotFoundException) {
            // shown under its package's name: an app no longer installed has no other
            Log.w("Health", "no name for $app", e)
            app
        }

    @PluginMethod
    fun mindfulOthers(call: PluginCall) = answering(call) {
        val names = mutableMapOf<String, String>()
        val sessions = JSArray()
        for (r in all(client(), emptySet())) {
            val app = r.metadata.dataOrigin.packageName
            if (app.startsWith(OURS)) continue
            sessions.put(
                JSObject()
                    .put("id", r.metadata.id)
                    .put("app", app)
                    .put("appName", names.getOrPut(app) { appName(app) })
                    .put("start", r.startTime.toEpochMilli())
                    .put("end", r.endTime.toEpochMilli())
            )
        }
        JSObject().put("sessions", sessions)
    }
}

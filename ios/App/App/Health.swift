// Apple Health: each stretch of a session, a mindful session (DESIGN.md, "Health"; the page's side is
// src/studio/health.ts, and native.ts's boundary). A call resolves only when what it says was done is
// done: a sample that cannot be read, a delete or a save that fails, or Health not allowing it, is
// rejected with the words and the trace.

import Capacitor
import Foundation
import HealthKit
import UIKit

extension NativePlugin {
    private static let healthStore = HKHealthStore()
    private var healthStore: HKHealthStore { Self.healthStore }
    private var mindfulType: HKCategoryType { HKObjectType.categoryType(forIdentifier: .mindfulSession)! }
    /// The session a sample belongs to: how a session's samples are found again, to replace or delete them.
    private static let sessionKey = "BellSilenceSession"

    private var healthState: String {
        guard HKHealthStore.isHealthDataAvailable() else { return "unavailable" }
        switch healthStore.authorizationStatus(for: mindfulType) {
        case .sharingAuthorized: return "on"
        case .sharingDenied: return "off"
        default: return "ask"
        }
    }

    /// {write, read, history}: whether sessions can be written, and whether reading has been asked.
    /// Apple never says whether a read was allowed, so asked is 'unknown'; how far back is part of it.
    private func state(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            return call.resolve(["write": "unavailable", "read": "unavailable", "history": "unavailable"])
        }
        healthStore.getRequestStatusForAuthorization(toShare: [], read: [mindfulType]) { status, error in
            if let error { return call.fail(error) }
            let read = status == .shouldRequest ? "ask" : "unknown"
            call.resolve(["write": self.healthState, "read": read, "history": read])
        }
    }

    @objc func health(_ call: CAPPluginCall) { state(call) }

    /// Apple's one sheet, for writing and reading together; the person can refuse either. Asked
    /// already, it shows nothing.
    @objc func connectHealth(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return state(call) }
        healthStore.requestAuthorization(toShare: [mindfulType], read: [mindfulType]) { _, error in
            if let error { return call.fail(error) }
            self.state(call)
        }
    }

    /// The Health app, where what is allowed is changed.
    @objc func openHealth(_ call: CAPPluginCall) {
        guard let url = URL(string: "x-apple-health://") else { return call.bug("openHealth: no address for Apple Health") }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("Apple Health could not be opened") }
            }
        }
    }

    /// Every mindful session other apps saved: ours (the phone's and the watch's: our bundle id) are
    /// never read back as theirs.
    @objc func mindfulOthers(_ call: CAPPluginCall) {
        guard let ours = Bundle.main.bundleIdentifier else { return call.bug("the app has no bundle identifier") }
        let byStart = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let query = HKSampleQuery(
            sampleType: mindfulType, predicate: nil, limit: HKObjectQueryNoLimit, sortDescriptors: [byStart]
        ) { _, found, error in
            guard let found else { return error.map { call.fail($0) } ?? call.bug("Apple Health did not answer") }
            let sessions: [JSObject] = found.compactMap { s -> JSObject? in
                let source = s.sourceRevision.source
                if source.bundleIdentifier.hasPrefix(ours) { return nil }
                return [
                    "id": s.uuid.uuidString, "app": source.bundleIdentifier, "appName": source.name,
                    "start": s.startDate.timeIntervalSince1970 * 1000, "end": s.endDate.timeIntervalSince1970 * 1000,
                ]
            }
            call.resolve(["sessions": sessions])
        }
        healthStore.execute(query)
    }

    /// Whether Health takes a write now; refused here, so a call never says done when nothing was written.
    private func allowed(_ call: CAPPluginCall) -> Bool {
        let state = healthState
        if state == "on" { return true }
        call.reject("Apple Health is not allowing sessions to be written (\(state))")
        return false
    }

    /// What a session says with each of its samples: the session (so its samples are found again),
    /// and each thing its About says (session.ts: what played, the person's notes, their rating), as
    /// BellSilence and the key capitalized (BellSilenceName, BellSilenceNotes, BellSilenceRating).
    private func said(_ session: String, _ about: JSObject?) -> [String: Any] {
        var m: [String: Any] = [Self.sessionKey: session]
        for (k, v) in about ?? [:] {
            let key = "BellSilence" + k.prefix(1).uppercased() + k.dropFirst()
            if let text = v as? String, !text.isEmpty { m[key] = text }
            else if let n = v as? NSNumber { m[key] = n }
        }
        return m
    }
    /// A sample under its own sync identifier: saved again with a later version, it takes the place of
    /// the one there, so what it says is changed with nothing deleted first.
    private func sample(_ id: String, _ start: Date, _ end: Date, _ said: [String: Any]) -> HKCategorySample {
        let version = Int(Date().timeIntervalSince1970 * 1000)
        return HKCategorySample(
            type: mindfulType, value: HKCategoryValue.notApplicable.rawValue, start: start, end: end,
            metadata: said.merging([HKMetadataKeySyncIdentifier: id, HKMetadataKeySyncVersion: version]) { a, _ in a })
    }
    private func these(_ session: String) -> NSPredicate {
        HKQuery.predicateForObjects(withMetadataKey: Self.sessionKey, allowedValues: [session])
    }
    private func save(_ samples: [HKCategorySample], _ call: CAPPluginCall) {
        guard !samples.isEmpty else { return call.resolve() }
        healthStore.save(samples) { done, error in
            if let error { return call.fail(error) }
            if !done { return call.bug("Apple Health saved nothing and did not say why") }
            call.resolve()
        }
    }

    /// A session's samples, its whole set: what was written of it before goes, these take its place
    /// (none: it is gone). Each carries what the session says, and its own sync identifier
    /// (session:i), so the same stretch is never two samples.
    @objc func mindful(_ call: CAPPluginCall) {
        guard let session = call.getString("session"), !session.isEmpty else { return call.bug("mindful: no session is named") }
        guard let list = call.getArray("samples") as? [JSObject] else {
            return call.bug("mindful: samples is not a list of {id, start, end}")
        }
        guard allowed(call) else { return }
        let said = said(session, call.getObject("about"))
        var samples: [HKCategorySample] = []
        for (i, s) in list.enumerated() {
            guard let id = s["id"] as? String, let start = s["start"] as? Double, let end = s["end"] as? Double,
                  start.isFinite, end.isFinite, end > start
            else { return call.bug("mindful: sample \(i) of \(list.count) needs an id, a start and a later end (ms)") }
            samples.append(sample(id, Date(timeIntervalSince1970: start / 1000), Date(timeIntervalSince1970: end / 1000), said))
        }
        healthStore.deleteObjects(of: mindfulType, predicate: these(session)) { _, _, error in
            // quiet: "no data" is a session nothing was written of yet; any other failure is the call's
            if let error, (error as? HKError)?.code != .errorNoData { return call.fail(error) }
            self.save(samples, call)
        }
    }

    /// What a session says, said again on its samples still in Health (each as it was, with what it
    /// says now); one the person deleted there stays deleted.
    @objc func mindfulAbout(_ call: CAPPluginCall) {
        guard let session = call.getString("session"), !session.isEmpty else { return call.bug("mindfulAbout: no session is named") }
        guard allowed(call) else { return }
        let said = said(session, call.getObject("about"))
        let query = HKSampleQuery(
            sampleType: mindfulType, predicate: these(session), limit: HKObjectQueryNoLimit, sortDescriptors: nil
        ) { _, found, error in
            guard let found else { return error.map { call.fail($0) } ?? call.bug("Apple Health did not answer") }
            var again: [HKCategorySample] = []
            for s in found {
                guard let id = s.metadata?[HKMetadataKeySyncIdentifier] as? String else {
                    return call.bug("mindfulAbout: a sample of this session in Apple Health has no sync identifier")
                }
                again.append(self.sample(id, s.startDate, s.endDate, said))
            }
            self.save(again, call)
        }
        healthStore.execute(query)
    }
}

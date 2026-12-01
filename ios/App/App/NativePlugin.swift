// The shell's side of src/native.ts: three messages from the page, and one back to it.
// - playing: the session, shown as a Live Activity (Lock Screen and Dynamic Island); the screen is
//   kept awake while it plays
// - catalog: the practices and bells the watch offers, kept and passed on to the watch
// - bell: a bell's sound (WAV), kept and passed on to the watch
// - back: press { to }, the Live Activity's Pause / Resume (kept until the page takes it); and
//   problem { doing, error }, a failure the page did not ask about (passing things to the watch)
// What the watch has is kept here too, so a watch paired or installed later gets it all.
import ActivityKit
import Capacitor
import Foundation
import UIKit
import WatchConnectivity

@objc(NativePlugin)
public class NativePlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "NativePlugin"
    public let jsName = "Native"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "playing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "catalog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bell", returnType: CAPPluginReturnPromise),
    ]

    private static let catalogKey = "watch.catalog"
    /// the bells the watch has (their keys), so each is sent once; forgotten when the watch app goes
    private static let deliveredKey = "watch.delivered"
    private var delivered: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: Self.deliveredKey) ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: Self.deliveredKey) }
    }
    /// the Live Activity's changes, one after another in the order the page sent them
    private var shown: Task<Void, Never>?
    private var bellsDir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("bells", isDirectory: true)
    }

    override public func load() {
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
        if #available(iOS 17.0, *) {
            Task { @MainActor [weak self] in
                Press.handler = { to in
                    self?.notifyListeners("press", data: ["to": to], retainUntilConsumed: true)
                }
            }
        }
    }

    // ---------- the session, as a Live Activity ----------
    @objc func playing(_ call: CAPPluginCall) {
        let state = call.getObject("state")
        // the screen stays awake while a practice plays (the web view's own wake lock is not to be relied on)
        let awake = (state?["state"] as? String) == SessionState.playing.rawValue
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = awake }
        guard #available(iOS 16.2, *) else { return call.resolve() }
        let before = shown
        shown = Task {
            await before?.value
            do {
                try await self.show(state)
                call.resolve()
            } catch {
                call.reject("\(error.localizedDescription)")
            }
        }
    }

    @available(iOS 16.2, *)
    private func show(_ state: JSObject?) async throws {
        let running = Activity<SessionAttributes>.activities
        guard let s = state, let id = s["id"] as? String, let name = s["name"] as? String,
              let st = (s["state"] as? String).flatMap(SessionState.init(rawValue:)), let at = s["at"] as? Double, let length = s["length"] as? Double
        else {
            // left: gone at once
            for a in running { await a.end(nil, dismissalPolicy: .immediate) }
            return
        }
        let content = ActivityContent(
            state: SessionAttributes.ContentState(state: st, at: at, length: length, stamped: Date()),
            staleDate: nil)
        // another practice: the old one goes
        for a in running where a.attributes.id != id { await a.end(nil, dismissalPolicy: .immediate) }
        if let a = Activity<SessionAttributes>.activities.first(where: { $0.attributes.id == id }) {
            if st == .complete {
                await a.end(content, dismissalPolicy: .after(Date().addingTimeInterval(60)))
            } else {
                await a.update(content)
            }
            return
        }
        // the person has turned Live Activities off for the app: nothing to show, which is not a failure
        guard ActivityAuthorizationInfo().areActivitiesEnabled, st != .complete else { return }
        _ = try Activity.request(attributes: SessionAttributes(id: id, name: name), content: content, pushType: nil)
    }

    // ---------- the watch ----------
    @objc func catalog(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("no catalog") }
        UserDefaults.standard.set(json, forKey: Self.catalogKey)
        do {
            try sendCatalog()
            call.resolve()
        } catch {
            call.reject("\(error.localizedDescription)")
        }
    }

    @objc func bell(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let b64 = call.getString("wav"), let data = Data(base64Encoded: b64)
        else { return call.reject("no bell sound") }
        do {
            try FileManager.default.createDirectory(at: bellsDir, withIntermediateDirectories: true)
            let url = bellsDir.appendingPathComponent("\(key).wav")
            try data.write(to: url, options: .atomic)
            delivered.remove(key)
            if watchReady { WCSession.default.transferFile(url, metadata: ["key": key]) }
            call.resolve()
        } catch {
            call.reject("\(error.localizedDescription)")
        }
    }

    private var watchReady: Bool {
        WCSession.isSupported() && WCSession.default.activationState == .activated
            && WCSession.default.isPaired && WCSession.default.isWatchAppInstalled
    }

    private func sendCatalog() throws {
        guard watchReady, let json = UserDefaults.standard.string(forKey: Self.catalogKey) else { return }
        try WCSession.default.updateApplicationContext(["catalog": json])
    }

    /** Everything kept, to a watch that has just come (paired, or the app installed). */
    private func sendAll() {
        guard watchReady else { return }
        do { try sendCatalog() } catch { problem("pass the practices to the watch", error) }
        let done = delivered
        let pending = Set(WCSession.default.outstandingFileTransfers.compactMap { $0.file.metadata?["key"] as? String })
        let files = (try? FileManager.default.contentsOfDirectory(at: bellsDir, includingPropertiesForKeys: nil)) ?? []
        for url in files where url.pathExtension == "wav" {
            let key = url.deletingPathExtension().lastPathComponent
            if !pending.contains(key) && !done.contains(key) { WCSession.default.transferFile(url, metadata: ["key": key]) }
        }
    }

    public func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated { sendAll() }
    }
    public func sessionWatchStateDidChange(_ session: WCSession) {
        if !session.isWatchAppInstalled { delivered = [] }
        sendAll()
    }
    public func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        guard let key = fileTransfer.file.metadata?["key"] as? String else { return }
        if let error { problem("pass a bell's sound to the watch", error) } else { delivered.insert(key) }
    }
    /// A failure no call is waiting for, told to the page (which shows it).
    private func problem(_ doing: String, _ error: Error) {
        notifyListeners("problem", data: ["doing": doing, "error": error.localizedDescription])
    }
    public func sessionDidBecomeInactive(_ session: WCSession) {}
    public func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}

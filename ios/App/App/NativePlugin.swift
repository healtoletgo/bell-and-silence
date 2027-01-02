// The shell's side of src/native.ts: the messages from the page, and the events back to it.
// - playing: the session, shown as a Live Activity (Lock Screen and Dynamic Island); the screen is
//   kept awake while it plays
// - catalog: the practices and bells the watch offers, kept and passed on to the watch
// - bell: a bell's sound (WAV), kept, and passed on to the watch when it asks for it
// - mindful: a session's stretches, its whole set, as mindful sessions in Apple Health ([] when it is
//   gone), each with its name and notes; mindfulAbout: those said again on what is still there; health: how writing and reading Apple Health stand (native-health.ts);
//   connectHealth: ask to write and read
// - file: a file's bytes, a slice at a time, written under its name; share: that file in the share
//   sheet (how a file is handed to the person here: the web view ignores a download link)
// - took { id }: the page keeps the watch's session of this id (below)
// - back: press { to }, the Live Activity's Pause / Resume (kept until the page takes it); and
//   problem { doing, error }, a failure the page did not ask about (passing things to the watch); and
//   session { json }, a session the watch played (kept here and offered until the page took it)
// - your devices (Devices.swift): say, find, serve and post, the page's Shell; answer, the page's
//   answer to a request (back: request { n, path, body }, found { id, addresses }); scan, a QR code
//   read by the camera ({ text }; none when Cancel is pressed)
// The watch asks for the sounds it lacks (need: [keys]) whenever practices reach it, so a watch
// paired, reinstalled or replaced later gets them all; nothing here keeps track of what it has.
import ActivityKit
import AVFoundation
import Capacitor
import Foundation
import UIKit
import WatchConnectivity

/// A failure's whole account for the report: the error's domain and code, the errors under it, and
/// the calls that led to where it was raised or caught here.
func trace(_ error: Error?) -> String {
    var lines: [String] = []
    var next = error.map { $0 as NSError }
    while let e = next, lines.count < 16 {
        lines.append("\(e.domain) \(e.code): \(e.localizedDescription)")
        next = e.userInfo[NSUnderlyingErrorKey] as? NSError
    }
    return (lines + Thread.callStackSymbols).joined(separator: "\n")
}

extension CAPPluginCall {
    /// A failure with its own words (the system's, or ours for the person).
    func fail(_ error: Error) {
        reject(error.localizedDescription, nil, error, ["trace": trace(error)])
    }
    /// The app's own failure: the card says so, and these words go in the report.
    func bug(_ words: String) {
        reject(words, "internal", nil, ["trace": trace(nil)])
    }
}

@objc(NativePlugin)
public class NativePlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "NativePlugin"
    public let jsName = "Native"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "playing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "catalog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bell", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mindful", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mindfulAbout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "health", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connectHealth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mindfulOthers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "file", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "took", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "say", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "find", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "serve", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "answer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "post", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "settings", returnType: CAPPluginReturnPromise),
    ]
    /// your devices: the listener, Bonjour, and the POST to another (Devices.swift)
    private let devices = DevicesShell()

    private static let catalogKey = "watch.catalog"
    /// bells the watch asked for that are not here yet: sent as they come
    private var wanted = Set<String>()
    /// the Live Activity's changes, one after another in the order the page sent them
    private var shown: Task<Void, Never>?
    private var bellsDir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("bells", isDirectory: true)
    }

    override public func load() {
        devices.tell = { [weak self] event, data in self?.notifyListeners(event, data: data) }
        offerKept()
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

    /// Text, on the phone's clipboard.
    @objc func copy(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else { return call.bug("no text to copy") }
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            call.resolve()
        }
    }

    // ---------- your devices ----------
    @objc func say(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let v = call.getInt("v") else { return call.bug("say: no id or v") }
        devices.say(id: id, v: v) { r in
            switch r {
            case .success(let me): call.resolve(me)
            case .failure(let err): call.fail(err)
            }
        }
    }
    @objc func rest(_ call: CAPPluginCall) {
        devices.rest { call.resolve() }
    }
    @objc func find(_ call: CAPPluginCall) {
        devices.find()
        call.resolve()
    }
    @objc func serve(_ call: CAPPluginCall) {
        devices.serve { r in
            if case .failure(let err) = r { call.fail(err) } else { call.resolve() }
        }
    }
    @objc func answer(_ call: CAPPluginCall) {
        guard let n = call.getInt("n") else { return call.bug("answer: no n") }
        devices.answer(n, call.getString("body").flatMap { Data(base64Encoded: $0) })
        call.resolve()
    }
    @objc func post(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), let body = call.getString("body").flatMap({ Data(base64Encoded: $0) })
        else { return call.bug("post: no address or body") }
        devices.post(address, body) { r in
            switch r {
            case .success(let data): call.resolve(["body": data.base64EncodedString()])
            case .failure(let err): call.fail(err)
            }
        }
    }
    @objc func scan(_ call: CAPPluginCall) {
        guard ScanController.hasCamera else { return call.reject("this device has no camera") }
        // Screen Time or a manager keeps it off: this app's page in Settings has no switch for it
        if AVCaptureDevice.authorizationStatus(for: .video) == .restricted {
            return call.reject("the camera is turned off on this device, by Screen Time or whoever manages it")
        }
        // iOS asks once; after a no, this answers no at once, without a word to the person
        AVCaptureDevice.requestAccess(for: .video) { allowed in
            DispatchQueue.main.async {
                guard allowed else { return call.reject("the camera is not allowed (Settings, Bell & Silence)", "refused") }
                // over whatever is shown; once (a second press while it is open does nothing)
                var top = self.bridge?.viewController
                while let shown = top?.presentedViewController { top = shown }
                guard let top, !(top is ScanController) else { return call.bug("no window to scan in") }
                top.present(ScanController { r in
                    switch r {
                    case .success(let text): call.resolve(text.map { ["text": $0] } ?? [:])
                    case .failure(let err): call.fail(err)
                    }
                }, animated: true)
            }
        }
    }

    /// This app's own page in Settings, where the camera and the local network are allowed.
    @objc func settings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { return call.bug("no address for Settings") }
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.bug("Settings did not open") }
            }
        }
    }

    // ---------- the session, as a Live Activity ----------
    @objc func playing(_ call: CAPPluginCall) {
        let state = call.getObject("state")
        // the screen stays awake while a practice plays (the web view's own wake lock is not to be relied on)
        let awake = (state?["state"] as? String) == SessionState.playing.rawValue
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = awake }
        // what goes with the session never stops it being shown: its failure is the call's, afterwards
        var beside: Error?
        do { try Sit.shared.playing(state) } catch { beside = error }
        let answer = { if let beside { call.fail(beside) } else { call.resolve() } }
        guard #available(iOS 16.2, *) else { return answer() }
        let before = shown
        shown = Task {
            await before?.value
            do {
                try await self.show(state)
                answer()
            } catch {
                call.fail(error)
            }
        }
    }

    @available(iOS 16.2, *)
    private func show(_ state: JSObject?) async throws {
        let running = Activity<SessionAttributes>.activities
        guard let s = state else {
            // left: gone at once
            for a in running { await a.end(nil, dismissalPolicy: .immediate) }
            return
        }
        guard let id = s["id"] as? String, let name = s["name"] as? String,
              let st = (s["state"] as? String).flatMap(SessionState.init(rawValue:)), let at = s["at"] as? Double
        else {
            // the session shown stays: what cannot be read does not end it
            throw NSError(domain: "BellSilence", code: 1, userInfo: [NSLocalizedDescriptionKey: "the session to show could not be read"])
        }
        // none (null): it has no end
        let length = s["length"] as? Double
        // where it is, is true once the sound starts: after a warm-up
        let begins = Date().addingTimeInterval(s["lead"] as? Double ?? 0)
        let content = ActivityContent(
            state: SessionAttributes.ContentState(state: st, at: at, length: length, stamped: begins),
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

    // ---------- a file, handed to the person: written in slices, then the share sheet ----------
    /// Where files are written before they are handed on, each under its own name.
    private var filesDir: URL { FileManager.default.temporaryDirectory.appendingPathComponent("files", isDirectory: true) }
    /// Its own name, as the share sheet and Files show it, always inside filesDir (a slash cannot be
    /// in a file's name; "." and ".." are no file's name).
    private func fileURL(_ name: String) -> URL? {
        let n = name.replacingOccurrences(of: "/", with: "-")
        return n.isEmpty || n == "." || n == ".." ? nil : filesDir.appendingPathComponent(n)
    }

    /// Bytes of a file (base64), written at `at`, a count of bytes; at 0 the file begins again (what
    /// was there under that name goes).
    @objc func file(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let url = fileURL(name), let at = call.getInt("at"), at >= 0,
              let b64 = call.getString("data"), let data = Data(base64Encoded: b64)
        else { return call.bug("no file") }
        do {
            if at == 0 {
                try FileManager.default.createDirectory(at: filesDir, withIntermediateDirectories: true)
                guard FileManager.default.createFile(atPath: url.path, contents: nil) else {
                    return call.bug("could not begin \(name)")
                }
            }
            let h = try FileHandle(forWritingTo: url)
            // quiet: what was written is written; a failure to close the handle loses none of it
            defer { try? h.close() }
            // what lay past here goes (a slice written again); at 0 the file is new and empty already
            if at > 0 { try h.truncate(atOffset: UInt64(at)) }
            try h.write(contentsOf: data)
            call.resolve()
        } catch {
            call.fail(error)
        }
    }

    /// The file written under this name, in the share sheet (on iPad a popover centred on the page);
    /// resolved when the sheet closes having handed it on, `declined` when it closes without a
    /// choice. The file goes then.
    @objc func share(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let url = fileURL(name) else { return call.bug("no file") }
        guard FileManager.default.fileExists(atPath: url.path) else { return call.bug("\(name) was not written") }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else { return call.bug("nothing to show the share sheet on") }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            self.setCenteredPopover(sheet)
            sheet.completionWithItemsHandler = { chosen, done, _, error in
                // a choice cancelled (Save to Files, then Cancel) leaves the sheet up: not yet ended
                if !done, error == nil, chosen != nil { return }
                // quiet: a temporary file, written over at its next use and cleared by the system
                try? FileManager.default.removeItem(at: url)
                if let error { return call.fail(error) }
                if done { call.resolve() } else { call.reject("declined", "declined") }
            }
            host.present(sheet, animated: true)
        }
    }

    // ---------- the watch ----------
    /// Whether there is a watch to send to, and what holds the bells for it: an id kept among them, so
    /// that a phone that does not have them (restored without them) has another.
    @objc func watch(_ call: CAPPluginCall) {
        guard WCSession.isSupported() else { return call.reject("this device takes no Apple Watch", "absent") }
        do {
            try FileManager.default.createDirectory(at: bellsDir, withIntermediateDirectories: true)
            let url = bellsDir.appendingPathComponent("holder")
            if !FileManager.default.fileExists(atPath: url.path) {
                try Data(UUID().uuidString.utf8).write(to: url, options: .atomic)
            }
            let holder = try String(contentsOf: url, encoding: .utf8)
            // not known until the session is active: asked again at the next send
            let paired = WCSession.default.activationState == .activated && WCSession.default.isPaired
            call.resolve(["phone": holder, "watches": paired ? ["watch"] : []])
        } catch {
            call.fail(error)
        }
    }

    @objc func catalog(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.bug("no catalog") }
        UserDefaults.standard.set(json, forKey: Self.catalogKey)
        do {
            try sendCatalog()
            call.resolve()
        } catch {
            call.fail(error)
        }
    }

    @objc func bell(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let b64 = call.getString("wav"), let data = Data(base64Encoded: b64)
        else { return call.bug("no bell sound") }
        do {
            try FileManager.default.createDirectory(at: bellsDir, withIntermediateDirectories: true)
            let url = bellsDir.appendingPathComponent("\(key).wav")
            try data.write(to: url, options: .atomic)
            DispatchQueue.main.async { if self.wanted.remove(key) != nil { self.send(key) } }
            call.resolve()
        } catch {
            call.fail(error)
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

    /** The practices, to a watch that has just come (paired, or the app installed): it asks for the sounds. */
    private func sendAll() {
        guard watchReady else { return }
        do { try sendCatalog() } catch { problem("pass the practices to the watch", error) }
    }

    /** One bell's sound to the watch, unless it is on its way already. */
    private func send(_ key: String) {
        guard watchReady else { return }
        let url = bellsDir.appendingPathComponent("\(key).wav")
        let pending = WCSession.default.outstandingFileTransfers.contains { ($0.file.metadata?["key"] as? String) == key }
        if !pending { WCSession.default.transferFile(url, metadata: ["key": key]) }
    }

    /** The watch asks for the sounds it lacks (a message, or queued): those here go now, the rest when they come. */
    public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { needed(message) }
    public func session(_ session: WCSession, didReceiveUserInfo info: [String: Any] = [:]) {
        if let json = info["session"] as? String { kept(json) } else { needed(info) }
    }

    // ---------- the watch's sessions: kept here until the page has them ----------
    private var sessionsDir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("watch-sessions", isDirectory: true)
    }
    /// A session the watch sent (its record, as JSON): kept in a file of its own, named by when it came
    /// and its id (one of our own when it names none), and offered to the page, which says when it took
    /// it (`took`); what it has not taken is offered again at each launch, in the order it came. What it
    /// cannot read it keeps itself, so nothing is let go here.
    private func kept(_ json: String) {
        let came = (Date().timeIntervalSince1970 * 1000).rounded()
        var id = String(format: "unnamed%.0f", came)
        do {
            let o = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
            if let named = o?["id"] as? String, !named.isEmpty, !named.contains("/") { id = named }
        } catch {
            // the page says so to the person, once; here it is kept as it came
            NSLog("a session from the watch is not JSON: %@", String(describing: error))
        }
        do {
            try FileManager.default.createDirectory(at: sessionsDir, withIntermediateDirectories: true)
            let name = String(format: "%015.0f-", came) + id + ".json"
            try Data(json.utf8).write(to: sessionsDir.appendingPathComponent(name), options: .atomic)
        } catch {
            problem("keep a session from your watch", error)
        }
        offer(json, id)
    }
    private func offer(_ json: String, _ id: String) {
        notifyListeners("session", data: ["json": json, "id": id], retainUntilConsumed: true)
    }
    private func keptFiles() throws -> [URL] {
        guard FileManager.default.fileExists(atPath: sessionsDir.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(at: sessionsDir, includingPropertiesForKeys: nil)
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
    }
    /// The id a kept session's file is named by: after the 15 digits of when it came, before `.json`.
    private func idOf(_ f: URL) -> String { String(f.deletingPathExtension().lastPathComponent.dropFirst(16)) }
    /// Every session from the watch the page has not taken yet, in the order they came.
    private func offerKept() {
        let doing = "read a session kept from your watch"
        do {
            for f in try keptFiles() {
                // each by itself: one that cannot be read does not hold back those after it
                do { offer(String(decoding: try Data(contentsOf: f), as: UTF8.self), idOf(f)) } catch { problem(doing, error) }
            }
        } catch {
            problem(doing, error)
        }
    }
    /// The page keeps the watch's session of this id: its file goes.
    @objc func took(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.bug("no session") }
        do {
            for f in try keptFiles() where idOf(f) == id { try FileManager.default.removeItem(at: f) }
            call.resolve()
        } catch {
            call.fail(error)
        }
    }
    private func needed(_ info: [String: Any]) {
        guard let need = info["need"] as? [String] else { return }
        DispatchQueue.main.async {
            for key in need {
                if FileManager.default.fileExists(atPath: self.bellsDir.appendingPathComponent("\(key).wav").path) {
                    self.send(key)
                } else {
                    self.wanted.insert(key)
                }
            }
        }
    }

    public func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated { sendAll() }
    }
    public func sessionWatchStateDidChange(_ session: WCSession) { sendAll() }
    public func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        guard let key = fileTransfer.file.metadata?["key"] as? String else { return }
        if let error { problem("pass a bell’s sound to the watch (\(key))", error) }
    }
    /// A failure no call is waiting for, told to the page (which shows it).
    private func problem(_ doing: String, _ error: Error) {
        notifyListeners("problem", data: ["doing": doing, "error": error.localizedDescription, "trace": trace(error)])
    }
    public func sessionDidBecomeInactive(_ session: WCSession) {}
    public func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}

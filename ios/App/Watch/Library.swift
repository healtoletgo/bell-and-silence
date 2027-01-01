// What the phone sent (src/native.ts): the catalog, and each bell's sound. Kept, so the watch has
// them without the phone nearby.
import Foundation
import SwiftUI
import WatchConnectivity

/** A breath's pattern: seconds in, held in, out, held out. */
struct Pattern: Decodable, Hashable {
    let inhale: Double
    let holdIn: Double
    let exhale: Double
    let holdOut: Double
}

/** One thing a practice does at its time, in the app's layout shape. */
enum Event: Decodable {
    case bell(t: Double, bell: String, force: Double)
    /** the breath guided from here until the next; nil guides none */
    case breath(t: Double, pattern: Pattern?)
    /** the text shown from here until the next */
    case text(t: Double, text: String)
    case image(t: Double, scene: String)
    case other

    private enum K: String, CodingKey { case t, kind, bell, force, pattern, text, scene }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        let t = try c.decode(Double.self, forKey: .t)
        switch try c.decode(String.self, forKey: .kind) {
        case "bell": self = .bell(t: t, bell: try c.decode(String.self, forKey: .bell), force: try c.decodeIfPresent(Double.self, forKey: .force) ?? 0)
        case "breath": self = .breath(t: t, pattern: try c.decodeIfPresent(Pattern.self, forKey: .pattern))
        case "text": self = .text(t: t, text: try c.decode(String.self, forKey: .text))
        case "image": self = .image(t: t, scene: try c.decode(String.self, forKey: .scene))
        default: self = .other
        }
    }
    var t: Double {
        switch self {
        case let .bell(t, _, _), let .breath(t, _), let .text(t, _), let .image(t, _): return t
        case .other: return 0
        }
    }
}

struct Practice: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let notes: String
    /** null in the catalog for a practice with no end (∞) */
    private let seconds: Double?
    var length: Double { seconds ?? .infinity }
    private enum CodingKeys: String, CodingKey { case id, name, notes, events, drawn, seconds = "length" }
    let events: [Event]
    /** the draw it was laid out from (src/time/watch.ts), named again by a session of it; none in a catalog from before */
    let drawn: Double?
    static func == (a: Practice, b: Practice) -> Bool { a.id == b.id }
    func hash(into h: inout Hasher) { h.combine(id) }
}

struct Bell: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let notes: String
    let bell: String
    /** how hard it is struck (dB, 0 the loudest), applied as a gain */
    let force: Double
    private enum Keys: String, CodingKey { case id, name, notes, bell, force }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        // a catalog kept from before bells had notes reads as none
        notes = try c.decodeIfPresent(String.self, forKey: .notes) ?? ""
        bell = try c.decode(String.self, forKey: .bell)
        force = try c.decodeIfPresent(Double.self, forKey: .force) ?? 0
    }
    static func == (a: Bell, b: Bell) -> Bool { a.id == b.id }
    func hash(into h: inout Hasher) { h.combine(id) }
}

/** A star of the real sky, as the app draws it: x, y −1..1 of half the longer side (y up), radius, brightness, colour. */
struct Star: Decodable {
    let x: Double
    let y: Double
    let r: Double
    let a: Double
    /** how fast it drifts across: a share of the shorter side each second (the near stars most) */
    let d: Double
    /** its colour, read once from the rgb(r,g,b) the app wrote */
    let colour: Color

    private enum Keys: String, CodingKey { case x, y, d, r, a, fill }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        x = try c.decode(Double.self, forKey: .x)
        y = try c.decode(Double.self, forKey: .y)
        r = try c.decode(Double.self, forKey: .r)
        a = try c.decode(Double.self, forKey: .a)
        // a catalog from before the stars drifted: at rest
        d = try c.decodeIfPresent(Double.self, forKey: .d) ?? 0
        let n = try c.decode(String.self, forKey: .fill).split(whereSeparator: { !$0.isNumber }).compactMap { Double($0) }
        colour = n.count == 3 ? Color(red: n[0] / 255, green: n[1] / 255, blue: n[2] / 255) : .white
    }
}

struct Catalog: Decodable {
    let stars: [Star]
    let practices: [Practice]
    let bells: [Bell]
}

final class Library: NSObject, ObservableObject, WCSessionDelegate {
    @Published private(set) var catalog: Catalog?
    /** What went wrong, each said once, on Home. */
    @Published private(set) var problems: [String] = []
    var problem: String? { problems.isEmpty ? nil : problems.joined(separator: "\n") }
    /** One quiet line about the last bell that made no sound (Sound), on Home and the player. */
    @Published var note: String?
    static let notArrived = "The sound has not arrived from your phone yet."
    private static let reading = "read what your iPhone sent"

    private let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private var catalogURL: URL { docs.appendingPathComponent("catalog.json") }
    var bellsDir: URL { docs.appendingPathComponent("bells", isDirectory: true) }
    /** A bell's sound: built into the app (the built-in bells), else as the phone sent it; nil if neither has it yet. */
    func soundURL(_ key: String) -> URL? {
        if let u = Bundle.main.url(forResource: key, withExtension: "wav", subdirectory: "bells") { return u }
        let u = bellsDir.appendingPathComponent("\(key).wav")
        return FileManager.default.fileExists(atPath: u.path) ? u : nil
    }

    override init() {
        super.init()
        if FileManager.default.fileExists(atPath: catalogURL.path) {
            do { take(try Data(contentsOf: catalogURL)) } catch { report("read the practices kept here", error) }
        }
        // one left open (the app was ended while it played) ends, interrupted, before any other begins
        endOpen()
        // before it is active this only reads them, naming any it cannot
        sendEnded()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    // ---------- the sessions played here, kept and sent to the phone ----------
    /** The open session, written as it plays (Record), so one the app was ended in is found again. */
    private var openURL: URL { docs.appendingPathComponent("session.json") }
    /** The sessions ended and not yet handed to watchOS, a file each, named by when they ended (sent in that order). */
    private var endedDir: URL { docs.appendingPathComponent("ended", isDirectory: true) }
    /** Keep the open session (at each stretch's start and end, and every Record.checkpoint while it plays). */
    func write(_ r: Record) {
        do { try JSONEncoder().encode(r).write(to: openURL, options: .atomic) } catch { report("keep this session", error) }
    }
    /** A session ended: among the ended, no longer open, and sent (now, or once WatchConnectivity is active).
     *  One not kept (shorter than Record.keepS, not played to its end) is let go: as Cancel on the phone. */
    func send(_ r: Record) {
        guard r.kept else { return discard(openURL, "let a short session go") }
        do {
            try FileManager.default.createDirectory(at: endedDir, withIntermediateDirectories: true)
            let name = String(format: "%015.0f-", Record.now()) + r.id + ".json"
            try JSONEncoder().encode(r).write(to: endedDir.appendingPathComponent(name), options: .atomic)
            discard(openURL, "close this session")
        } catch {
            report("keep this session", error)
        }
        sendEnded()
    }
    /** Delete a file that is done with, if it is there. */
    private func discard(_ url: URL, _ doing: String) {
        guard FileManager.default.fileExists(atPath: url.path) else { return }
        do { try FileManager.default.removeItem(at: url) } catch { report(doing, error) }
    }
    /** The one left open: interrupted where it was last written, and among the ended. */
    private func endOpen() {
        guard FileManager.default.fileExists(atPath: openURL.path) else { return }
        do {
            var r = try JSONDecoder().decode(Record.self, from: Data(contentsOf: openURL))
            if r.how == nil { r.close(r.written, .interrupted) }
            send(r)
        } catch {
            report("read the last session", error)
            // set aside, not deleted: it can still be looked at
            let aside = docs.appendingPathComponent("session.bad-\(Int64(Record.now())).json")
            do { try FileManager.default.moveItem(at: openURL, to: aside) } catch { report("set aside an unreadable session", error) }
        }
    }
    /** Every ended session not already on its way to the phone, oldest first, by transferUserInfo (queued
     *  by watchOS: it outlasts the app and a phone away). Its file stays until didFinish says it arrived. */
    private func sendEnded() {
        guard WCSession.isSupported(), FileManager.default.fileExists(atPath: endedDir.path) else { return }
        // read whether or not it can send now, so an unreadable file is named at once
        let active = WCSession.default.activationState == .activated
        do {
            let waiting = Set(WCSession.default.outstandingUserInfoTransfers.compactMap { $0.userInfo["file"] as? String })
            let files = try FileManager.default.contentsOfDirectory(at: endedDir, includingPropertiesForKeys: nil)
                .sorted { $0.lastPathComponent < $1.lastPathComponent }
            for f in files where !waiting.contains(f.lastPathComponent) {
                // each by itself: one that cannot be read stays, named, and holds back none
                do {
                    let data = try Data(contentsOf: f)
                    _ = try JSONDecoder().decode(Record.self, from: data)
                    guard active else { continue }
                    WCSession.default.transferUserInfo(["session": String(decoding: data, as: UTF8.self), "file": f.lastPathComponent])
                } catch {
                    report("read the session in \(f.lastPathComponent)", error)
                }
            }
        } catch {
            report("look for sessions to send", error)
        }
    }

    private func take(_ data: Data) {
        do {
            let c = try JSONDecoder().decode(Catalog.self, from: data)
            DispatchQueue.main.async {
                self.catalog = c
                // only its own: what else went wrong is still to be read
                self.problems.removeAll { $0.hasPrefix("Could not \(Self.reading):") }
                self.askForSounds()
            }
        } catch {
            report(Self.reading, error)
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        guard state == .activated else { return }
        // the sessions ended while it was not active go to the phone
        DispatchQueue.main.async { self.sendEnded() }
        // what arrived while the app was closed; and the sounds still missing, asked for again
        if let json = session.receivedApplicationContext["catalog"] as? String { received(json) }
        else { DispatchQueue.main.async { self.askForSounds() } }
    }
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        if let json = context["catalog"] as? String { received(json) }
    }
    private func received(_ json: String) {
        let data = Data(json.utf8)
        do { try data.write(to: catalogURL, options: .atomic) } catch { report("keep the practices", error) }
        take(data)
    }
    func session(_ session: WCSession, didReceive file: WCSessionFile) {
        guard let key = file.metadata?["key"] as? String else { return }
        do {
            try FileManager.default.createDirectory(at: bellsDir, withIntermediateDirectories: true)
            let to = bellsDir.appendingPathComponent("\(key).wav")
            // quiet: there is usually no old copy to remove; a real problem shows in the move below
            try? FileManager.default.removeItem(at: to)
            try FileManager.default.moveItem(at: file.fileURL, to: to)
            DispatchQueue.main.async { if self.note == Self.notArrived { self.note = nil } }
        } catch {
            report("keep a bell’s sound", error)
        }
    }
    /** Ask the phone for every sound the practices and bells use that is not here (it sends each, as it has it). */
    private func askForSounds() {
        guard let c = catalog, WCSession.default.activationState == .activated else { return }
        var keys = Set(c.bells.map(\.bell))
        for p in c.practices { for case let .bell(_, b, _) in p.events { keys.insert(b) } }
        let missing = keys.filter { soundURL($0) == nil }
        guard !missing.isEmpty else { return }
        let need: [String: Any] = ["need": Array(missing)]
        // the phone's app open: at once; else queued for when it next runs
        if WCSession.default.isReachable {
            WCSession.default.sendMessage(need, replyHandler: nil) { error in
                self.report("ask your iPhone for the bells' sounds", error)
                WCSession.default.transferUserInfo(need)
            }
        } else {
            WCSession.default.transferUserInfo(need)
        }
    }
    func sessionReachabilityDidChange(_ session: WCSession) {
        // what was given up is sent again
        if session.isReachable { DispatchQueue.main.async { self.sendEnded() } }
    }
    func session(_ session: WCSession, didFinish transfer: WCSessionUserInfoTransfer, error: Error?) {
        let isSession = transfer.userInfo["session"] != nil
        if let error {
            // watchOS keeps a transfer that failed for want of the phone; this is one it gave up (a session's file stays)
            report(isSession ? "send a session to your iPhone" : "ask your iPhone for the bells' sounds", error)
        } else if let name = transfer.userInfo["file"] as? String {
            DispatchQueue.main.async { self.discard(self.endedDir.appendingPathComponent(name), "clear a session your iPhone has") }
        }
    }
    /** A failure, shown on the watch: what could not be done, and why. */
    func report(_ doing: String, _ error: Error) {
        let reason = error.localizedDescription.trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        let said = "Could not \(doing): \(reason)."
        DispatchQueue.main.async { if !self.problems.contains(said) { self.problems.append(said) } }
    }
}

// A practice played on the watch: its bells at their times (from the phone's layout, so timing is
// decided once, there), the breath it guides, the scene it shows. It runs in a mindfulness session,
// so it goes on with the wrist down.
import Foundation
import WatchKit

/** How a session ended, in the app's words (src/time/session.ts How). */
enum How: String, Codable {
    case complete, stopped, interrupted
}
/** A stretch that played: from a position to a position (s), begun at a wall instant (ms since 1970). */
struct Stretch: Codable {
    let at: Double
    var to: Double
    let wall: Double
}
/**
 * What the watch alone knows of a session it played (src/time/watch.ts WatchRecord): the phone
 * makes it whole from the draw it names. Its rules are the app's (src/time/session.ts): a stretch
 * begins at Play and Resume and ends at Pause; written at each, and every `checkpoint` while it
 * plays; `written` is when it was last written.
 */
struct Record: Codable {
    /** as session.ts CHECKPOINT_MS (15 s): how often the open session is written while it plays */
    static let checkpoint: Double = 15
    let id: String
    let of: String
    let drawn: Double
    let tz: String
    var stretches: [Stretch]
    var how: How?
    var written: Double

    /** ms since 1970, as the app's clock */
    static func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
    /** A new session id, as session.ts sessionId: `s`, the time and five random characters, in base 36. */
    static func newId(_ now: Double) -> String {
        let tail = String(Int.random(in: 0..<60_466_176), radix: 36)
        return "s" + String(Int64(now), radix: 36) + String(repeating: "0", count: 5 - tail.count) + tail
    }
    /** begun as its first stretch begins */
    init(of p: Practice, at: Double) {
        let now = Self.now()
        id = Self.newId(now)
        of = p.id
        drawn = p.drawn ?? 0
        tz = TimeZone.current.identifier
        stretches = [Stretch(at: at, to: at, wall: now)]
        written = now
    }
    /** a stretch begins (Resume): open again */
    mutating func begin(_ at: Double) {
        let now = Self.now()
        stretches.append(Stretch(at: at, to: at, wall: now))
        how = nil
        written = now
    }
    /** the last stretch has reached `pos` */
    mutating func reach(_ pos: Double) {
        if let last = stretches.indices.last { stretches[last].to = max(stretches[last].to, pos) }
        written = Self.now()
    }
    /** Whether it is kept: it played Record.keepS (pauses not counted) or to its end (src/time/session.ts kept, KEEP_S). */
    static let keepS = 30.0
    var kept: Bool { how == .complete || stretches.reduce(0) { $0 + ($1.to - $1.at) } >= Self.keepS }
    mutating func close(_ at: Double, _ h: How) {
        how = h
        written = at
    }
}

final class Player: NSObject, ObservableObject, WKExtendedRuntimeSessionDelegate {
    let practice: Practice
    let library: Library
    @Published private(set) var state: SessionState = .playing
    /** what has gone wrong while it plays, said on the player (it plays on) */
    @Published private(set) var problem: String?
    private var started = Date()
    private var held: Double = 0
    private var next = 0
    private var tick: Timer?
    private var runtime: WKExtendedRuntimeSession?
    private let bells: [(t: Double, bell: String, force: Double)]
    /** this play's session, kept as it plays and sent to the phone when it ends; nil once sent */
    private var record: Record?
    /** when the timer last ticked: a long gap is the app suspended */
    private var ticked = Date()

    init(_ p: Practice, library: Library) {
        practice = p
        self.library = library
        bells = p.events.compactMap { if case let .bell(t, b, f) = $0 { return (t, b, f) } else { return nil } }.sorted { $0.t < $1.t }
        super.init()
    }

    /** Where the practice is, seconds. */
    var at: Double {
        switch state {
        case .playing: return min(practice.length, Date().timeIntervalSince(started))
        case .paused: return held
        case .complete: return practice.length
        }
    }

    func start() {
        library.note = nil
        Sound.shared.prepare(Set(bells.map(\.bell)), from: library)
        let r = WKExtendedRuntimeSession()
        r.delegate = self
        r.start()
        runtime = r
        run(from: 0)
        record = Record(of: practice, at: 0)
        save(nil)
    }

    /** The session written, its last stretch reaching `pos` (nil: where it is already). */
    private func save(_ pos: Double?) {
        guard var r = record else { return }
        if let pos { r.reach(pos) }
        record = r
        library.write(r)
    }
    /** The session ends, its last stretch reaching `pos` (nil: where it was last written), and how: sent to the phone. */
    private func finish(_ pos: Double?, _ how: How) {
        guard var r = record else { return }
        if let pos { r.reach(pos) }
        r.close(r.written, how)
        record = nil
        library.send(r)
    }

    private func run(from pos: Double) {
        started = Date().addingTimeInterval(-pos)
        ticked = Date()
        state = .playing
        // a bell exactly at the start sounds; those passed do not
        next = bells.firstIndex { $0.t >= pos - 0.01 } ?? bells.count
        tick?.invalidate()
        tick = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.step() }
    }

    private func step() {
        guard state == .playing else { return }
        // the app was suspended (no tick for a long while): what passed did not play. The session ends
        // where it was last written, interrupted; Resume begins another
        if Date().timeIntervalSince(ticked) > 2 * Record.checkpoint {
            held = record.flatMap { $0.stretches.last?.to } ?? held
            finish(nil, .interrupted)
            state = .paused
            Sound.shared.hush()
            return
        }
        ticked = Date()
        let now = at
        while next < bells.count, bells[next].t <= now {
            Sound.shared.play(bells[next].bell, force: bells[next].force, from: library)
            next += 1
        }
        if now >= practice.length {
            state = .complete
            tick?.invalidate()
            finish(practice.length, .complete)
        } else if let r = record, Record.now() - r.written >= Record.checkpoint * 1000 {
            save(now)
        }
    }

    func togglePause() {
        switch state {
        case .playing:
            held = at
            save(held)
            state = .paused
            Sound.shared.hush()
        case .paused:
            // after an interruption, a session of its own
            if record == nil { record = Record(of: practice, at: held) } else { record?.begin(held) }
            save(nil)
            run(from: held)
        case .complete: break
        }
    }

    /** Left (back): it stops, and the watch may rest. */
    func stop() {
        // left before the end: stopped where it was (played through, it has gone already)
        finish(state == .playing ? at : nil, .stopped)
        tick?.invalidate()
        Sound.shared.hush()
        runtime?.invalidate()
        runtime = nil
    }

    /** The scene at this moment: the last image event's, else darkness (as in the app). */
    var scene: String {
        let now = at
        var s = "dark"
        for e in practice.events { if case let .image(t, sc) = e, t <= now { s = sc } }
        return s
    }

    /** The text showing at this moment: the last reached, as in the app; none once complete. */
    var text: String? {
        guard state != .complete else { return nil }
        var s: String?
        for e in practice.events { if case let .text(t, x) = e, t <= at { s = x } }
        return s?.isEmpty == false ? s : nil
    }

    /** The breath at this moment, 0 out .. 1 in, or nil when the practice is not guiding one. */
    var breath: Double? {
        let now = at
        // the last breath reached guides, as in the app; none once the practice is complete
        guard state != .complete else { return nil }
        var last: (t: Double, p: Pattern?)?
        for e in practice.events { if case let .breath(t, p) = e, t <= now { last = (t, p) } }
        guard let (t, p) = last, let p else { return nil }
        let cycle = p.inhale + p.holdIn + p.exhale + p.holdOut
        guard cycle > 0 else { return nil }
        let u = (now - t).truncatingRemainder(dividingBy: cycle)
        let ease = { (x: Double) in 0.5 - 0.5 * cos(Double.pi * min(1, max(0, x))) }
        if u < p.inhale { return ease(u / p.inhale) }
        if u < p.inhale + p.holdIn { return 1 }
        if u < p.inhale + p.holdIn + p.exhale { return 1 - ease((u - p.inhale - p.holdIn) / p.exhale) }
        return 0
    }

    func extendedRuntimeSessionDidStart(_ s: WKExtendedRuntimeSession) {}
    func extendedRuntimeSessionWillExpire(_ s: WKExtendedRuntimeSession) {}
    func extendedRuntimeSession(_ s: WKExtendedRuntimeSession, didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        // ended by the person (none) or because it was done (sessionInProgress is another starting): not failures
        guard reason != .none, reason != .sessionInProgress else { return }
        // the practice plays on while the screen is up; said here, where it matters, with watchOS's reason
        let why = error.map { e in "\((e as NSError).domain) \((e as NSError).code)" } ?? "reason \(reason.rawValue)"
        NSLog("watchOS would not keep the session: %@", why)
        DispatchQueue.main.async {
            self.problem = "The watch could not keep this session going with the screen off."
        }
    }
}

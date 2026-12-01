// A practice played on the watch: its bells at their times (from the phone's layout, so timing is
// decided once, there), the breath it guides, the scene it shows. It runs in a mindfulness session,
// so it goes on with the wrist down.
import Foundation
import WatchKit

final class Player: NSObject, ObservableObject, WKExtendedRuntimeSessionDelegate {
    let practice: Practice
    private let library: Library
    @Published private(set) var state: SessionState = .playing
    /** what has gone wrong while it plays, said on the player (it plays on) */
    @Published private(set) var problem: String?
    private var started = Date()
    private var held: Double = 0
    private var next = 0
    private var tick: Timer?
    private var runtime: WKExtendedRuntimeSession?
    private let bells: [(t: Double, bell: String, force: Double)]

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
        Sound.shared.prepare(Set(bells.map(\.bell)), from: library)
        let r = WKExtendedRuntimeSession()
        r.delegate = self
        r.start()
        runtime = r
        run(from: 0)
    }

    private func run(from pos: Double) {
        started = Date().addingTimeInterval(-pos)
        state = .playing
        // a bell exactly at the start sounds; those passed do not
        next = bells.firstIndex { $0.t >= pos - 0.01 } ?? bells.count
        tick?.invalidate()
        tick = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.step() }
    }

    private func step() {
        guard state == .playing else { return }
        let now = at
        while next < bells.count, bells[next].t <= now {
            Sound.shared.play(bells[next].bell, force: bells[next].force, from: library)
            next += 1
        }
        if now >= practice.length {
            state = .complete
            tick?.invalidate()
        }
    }

    func togglePause() {
        switch state {
        case .playing:
            held = at
            state = .paused
            Sound.shared.hush()
        case .paused: run(from: held)
        case .complete: break
        }
    }

    /** Left (back): it stops, and the watch may rest. */
    func stop() {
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
        DispatchQueue.main.async {
            self.problem = "Keep your wrist raised: watchOS would not keep the practice running with the screen down (\(why))."
        }
    }
}

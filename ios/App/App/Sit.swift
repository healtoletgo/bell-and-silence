// What `playing` says beside the session (src/native.ts, NowPlaying). iPhone has a use for one part,
// the bells to be felt; `quiet` and `picture` are Android's (iOS lets an app do neither). A field
// left out is unchanged; no state at all (the session left) forgets them.
import Foundation

/// One bell's strike: when (seconds into the practice), and how it feels (src/bells/feel.ts).
struct Strike {
    let t: Double
    let points: [(at: Double, strength: Double)]
    let sharp: Double
}

struct SitError: LocalizedError {
    let words: String
    var errorDescription: String? { words }
}

final class Sit {
    static let shared = Sit()
    private(set) var strikes: [Strike] = []

    func playing(_ state: [String: Any]?) throws {
        guard let state else {
            strikes = []
            DispatchQueue.main.async { Felt.shared.left() }
            return
        }
        var bad: Error?
        if let all = state["strikes"] {
            do { strikes = try Sit.strikes(all) } catch {
                // none, rather than the ones before
                strikes = []
                bad = error
            }
        }
        // a bell struck as the practice completes still sounds, and is still felt
        switch state["state"] as? String {
        case "playing":
            let at = try Sit.number(state["at"], "at", 0, 1e7)
            let lead = try state["lead"].map { try Sit.number($0, "lead", 0, 61) } ?? 0
            let all = strikes
            DispatchQueue.main.async { Felt.shared.schedule(all, at: at, lead: lead) }
        case "paused": DispatchQueue.main.async { Felt.shared.silence() }
        default: break
        }
        if let bad { throw bad }
    }

    private static func strikes(_ all: Any) throws -> [Strike] {
        guard let list = all as? [[String: Any]] else { throw SitError(words: "strikes is a list of strikes") }
        return try list.enumerated().map { i, o in
            try strike("strikes[\(i)]", t: number(o["t"], "strikes[\(i)].t", 0, 1e7), o)
        }
    }

    /// A strike's feel, checked: points in time order, strengths and sharpness 0..1.
    static func strike(_ at: String, t: Double, _ o: [String: Any]) throws -> Strike {
        guard let p = o["points"] as? [[Any]], (1...16).contains(p.count) else {
            throw SitError(words: "\(at).points is a list of 1 to 16 [seconds, strength]")
        }
        var last = 0.0
        let points = try p.enumerated().map { i, pair -> (at: Double, strength: Double) in
            let here = "\(at).points[\(i)]"
            guard pair.count == 2 else { throw SitError(words: "\(here) is [seconds, strength]") }
            last = try number(pair[0], here + " time", last, 30)
            return (last, try number(pair[1], here + " strength", 0, 1))
        }
        return Strike(t: t, points: points, sharp: try number(o["sharp"], at + ".sharp", 0, 1))
    }

    static func number(_ v: Any?, _ name: String, _ min: Double, _ max: Double) throws -> Double {
        guard let x = (v as? NSNumber)?.doubleValue, x >= min, x <= max else {
            throw SitError(words: "\(name) is a number from \(min) to \(max), not \(v.map { "\($0)" } ?? "missing")")
        }
        return x
    }
}

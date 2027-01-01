// A bell, heard from the watch and felt on the wrist.
import AVFoundation
import WatchKit

final class Sound {
    static let shared = Sound()
    private static let notStarted = "Could not start the sound."
    private var players: [String: AVAudioPlayer] = [:]

    /** Where failures are told (the watch shows them). */
    var library: Library?

    private func attempt(_ doing: String, _ body: () throws -> Void) {
        do { try body() } catch { library?.report(doing, error) }
    }

    /** Ready the sounds a practice will need, so each plays on its time. */
    func prepare(_ keys: Set<String>, from library: Library) {
        self.library = library
        attempt("set up the sound") {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        }
        // a bell whose sound has not arrived yet is felt only (the tap), and `play` says so
        for k in keys where players[k] == nil {
            guard let url = library.soundURL(k) else { continue }
            attempt("open a bell’s sound") {
                let p = try AVAudioPlayer(contentsOf: url)
                p.prepareToPlay()
                players[k] = p
            }
        }
    }

    /** Play a bell: its sound if it has arrived, and always a tap on the wrist. */
    func play(_ key: String, force: Double, from library: Library) {
        // felt on the wrist: a light click, not a chime that would sound like a second bell
        WKInterfaceDevice.current().play(.click)
        prepare([key], from: library)
        guard let p = players[key] else {
            library.note = library.soundURL(key) == nil ? Library.notArrived : Self.notStarted
            return
        }
        attempt("start the sound") { try AVAudioSession.sharedInstance().setActive(true) }
        p.volume = Float(pow(10, min(0, force) / 20))
        p.currentTime = 0
        if !p.play() { library.note = Self.notStarted }
    }

    func hush() { players.values.forEach { $0.stop() } }
}

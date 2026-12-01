// A bell, heard from the watch and felt on the wrist.
import AVFoundation
import WatchKit

final class Sound {
    static let shared = Sound()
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
        // a bell whose sound has not arrived yet is felt only (the tap): not a failure
        for k in keys where players[k] == nil && FileManager.default.fileExists(atPath: library.soundURL(k).path) {
            attempt("open a bell's sound") {
                let p = try AVAudioPlayer(contentsOf: library.soundURL(k))
                p.prepareToPlay()
                players[k] = p
            }
        }
    }

    /** Play a bell: its sound if it has arrived, and always a tap on the wrist. */
    func play(_ key: String, from library: Library) {
        // felt on the wrist: a light click, not a chime that would sound like a second bell
        WKInterfaceDevice.current().play(.click)
        prepare([key], from: library)
        guard let p = players[key] else { return }
        attempt("start the sound") { try AVAudioSession.sharedInstance().setActive(true) }
        p.currentTime = 0
        p.play()
    }

    func hush() { players.values.forEach { $0.stop() } }
}

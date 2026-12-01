// A bell, heard from the watch and felt on the wrist.
import AVFoundation
import WatchKit

final class Sound {
    static let shared = Sound()
    private var players: [String: AVAudioPlayer] = [:]

    init() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
    }

    /** Ready the sounds a practice will need, so each plays on its time. */
    func prepare(_ keys: Set<String>, from library: Library) {
        for k in keys where players[k] == nil {
            if let p = try? AVAudioPlayer(contentsOf: library.soundURL(k)) {
                p.prepareToPlay()
                players[k] = p
            }
        }
    }

    /** Play a bell: its sound if it has arrived, and always a tap on the wrist. */
    func play(_ key: String, from library: Library) {
        WKInterfaceDevice.current().play(.notification)
        prepare([key], from: library)
        guard let p = players[key] else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        p.currentTime = 0
        p.play()
    }

    func hush() { players.values.forEach { $0.stop() } }
}

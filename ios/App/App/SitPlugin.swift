// The shell's side of src/native-sit.ts: what the motor can do (`motor`), one strike now
// (`vibrate`); back go `problem` and `note`. The bells to come with a practice arrive with `playing`
// (Sit) and are timed here. iOS plays haptics only with the screen on: with it off the bells sound
// and are not felt. `model` is which iPhone this is. `deviceVolume` is how loud this device is set, and is heard again as it changes. Do Not Disturb is not an app's to set, so `doNotDisturb` is unavailable.
// `output` is the name of what the sound goes to, said again as it changes, and `chooseOutput` opens the system's list.
import AVFoundation
import AVKit
import Capacitor
import CoreHaptics
import Foundation
import UIKit

/// Bells through Core Haptics. Everything here runs on the main thread.
final class Felt {
    static let shared = Felt()
    static let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    /// a strike found later than this is skipped, never fired in a burst
    private static let late = 0.5

    var tell: ((String, [String: Any]) -> Void)?
    private var engine: CHHapticEngine?
    private var running = false
    private var player: CHHapticPatternPlayer?
    private var pending: [DispatchWorkItem] = []
    /// a failure was said for this practice: the rest only go to the log
    private var said = false

    /// The strikes at or after `at` (seconds into the practice), `lead` seconds from now; they replace any to come.
    func schedule(_ strikes: [Strike], at: Double, lead: Double) {
        cancel()
        guard Felt.supported else { return }
        for s in strikes where s.t >= at - 0.001 {
            let due = ProcessInfo.processInfo.systemUptime + s.t - at + lead
            let item = DispatchWorkItem { [weak self] in
                let late = ProcessInfo.processInfo.systemUptime - due
                NSLog("Felt: strike at %.1f s of the practice, %.0f ms late", s.t, late * 1000)
                if late > Felt.late {
                    self?.note("vibrate for a bell", "it came \(Int(late * 1000)) ms late, so it was skipped")
                } else {
                    self?.play(s)
                }
            }
            pending.append(item)
            DispatchQueue.main.asyncAfter(deadline: .now() + (s.t - at + lead), execute: item)
        }
    }

    private func cancel() {
        for item in pending { item.cancel() }
        pending = []
    }

    /// Nothing more is felt: what is to come is dropped, and the motor stopped.
    func silence() {
        cancel()
        guard running, let player else { return }
        do { try player.stop(atTime: CHHapticTimeImmediate) } catch {
            note("stop the vibration", error.localizedDescription)
        }
        self.player = nil
    }

    func left() {
        silence()
        said = false
    }

    func play(_ s: Strike) {
        guard Felt.supported else { return }
        // locked or away: expected, so only a note
        guard UIApplication.shared.applicationState == .active else {
            return note("vibrate for a bell", "iPhone vibrates only while the screen is on")
        }
        do {
            let engine = try started()
            // one motor: a new strike replaces the one still ringing
            try player?.stop(atTime: CHHapticTimeImmediate)
            player = nil
            player = try engine.makePlayer(with: Felt.pattern(s))
            try player?.start(atTime: CHHapticTimeImmediate)
        } catch {
            running = false
            if said { return note("vibrate", error.localizedDescription) }
            said = true
            tell?("problem", ["doing": "vibrate", "error": error.localizedDescription, "trace": trace(error)])
        }
    }

    private func started() throws -> CHHapticEngine {
        if let engine, running { return engine }
        let e = try engine ?? CHHapticEngine()
        if engine == nil {
            e.playsHapticsOnly = true
            e.stoppedHandler = { [weak self] reason in
                DispatchQueue.main.async {
                    self?.running = false
                    self?.player = nil
                    self?.note("keep the vibration going", "the phone stopped it (reason \(reason.rawValue)); it starts again with the next bell")
                }
            }
            e.resetHandler = { [weak self] in
                DispatchQueue.main.async {
                    self?.running = false
                    self?.player = nil
                }
            }
            engine = e
        }
        try e.start()
        running = true
        return e
    }

    /// A tick at the strike, and a hum that follows the bell's decay.
    private static func pattern(_ s: Strike) throws -> CHHapticPattern {
        let sharpness = CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(s.sharp))
        var curves: [CHHapticParameterCurve] = []
        let length = s.points[s.points.count - 1].at
        // the curve scales every event, the tick too: full here, or a soft strike would be squared
        let tick = length > 0 ? 1 : Float(s.points[0].strength)
        var events = [
            CHHapticEvent(
                eventType: .hapticTransient,
                parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: tick), sharpness],
                relativeTime: 0)
        ]
        if length > 0 {
            events.append(
                CHHapticEvent(
                    eventType: .hapticContinuous,
                    parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: 1), sharpness],
                    relativeTime: 0, duration: length))
            curves.append(
                CHHapticParameterCurve(
                    parameterID: .hapticIntensityControl,
                    controlPoints: s.points.map {
                        CHHapticParameterCurve.ControlPoint(relativeTime: $0.at, value: Float($0.strength))
                    },
                    relativeTime: 0))
        }
        return try CHHapticPattern(events: events, parameterCurves: curves)
    }

    private func note(_ doing: String, _ error: String) {
        NSLog("Felt: %@: %@", doing, error)
        tell?("note", ["doing": doing, "error": error])
    }
}

@objc(SitPlugin)
public class SitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SitPlugin"
    public let jsName = "Sit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "motor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "doNotDisturb", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "model", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deviceVolume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "output", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chooseOutput", returnType: CAPPluginReturnPromise),
    ]
    /// this device's volume, watched from the first time it is asked for
    private var loud: NSKeyValueObservation?
    private let audio = DispatchQueue(label: "bellsilence.volume")

    override public func load() {
        Felt.shared.tell = { [weak self] event, data in
            self?.notifyListeners(event, data: data, retainUntilConsumed: true)
        }
        NotificationCenter.default.addObserver(
            self, selector: #selector(routed), name: AVAudioSession.routeChangeNotification, object: nil)
    }
    /// What the sound goes to, as iOS names it: Speaker, or what is connected.
    private var outputName: String {
        AVAudioSession.sharedInstance().currentRoute.outputs.map(\.portName).joined(separator: ", ")
    }
    @objc private func routed() {
        notifyListeners("output", data: ["name": outputName])
    }
    @objc func output(_ call: CAPPluginCall) {
        call.resolve(["name": outputName])
    }
    /// iOS opens its list only from a button of its own (AVRoutePickerView): one is put under the page, and pressed.
    private var picker: AVRoutePickerView?
    @objc func chooseOutput(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let page = self.bridge?.webView, let under = page.superview else {
                return call.reject("the page is not on the screen", "internal")
            }
            let view = self.picker ?? AVRoutePickerView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
            self.picker = view
            if view.superview !== under { under.insertSubview(view, belowSubview: page) }
            guard let button = view.subviews.compactMap({ $0 as? UIButton }).first else {
                return call.reject("iOS’s output button has changed, and was not found. Use Control Center", "internal")
            }
            button.sendActions(for: .touchUpInside)
            call.resolve()
        }
    }

    @objc func motor(_ call: CAPPluginCall) {
        call.resolve(["motor": Felt.supported ? "strength" : "none"])
    }
    @objc func vibrate(_ call: CAPPluginCall) {
        guard let o = call.getObject("strike") else { return call.reject("vibrate needs a strike", "internal") }
        do {
            let strike = try Sit.strike("strike", t: 0, o)
            DispatchQueue.main.async { Felt.shared.play(strike) }
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, "internal", error, ["trace": trace(error)])
        }
    }
    /// Which iPhone this is, as Apple names the machine (iPhone18,1): the web side knows where each has its buttons.
    @objc func model(_ call: CAPPluginCall) {
        #if targetEnvironment(simulator)
        call.resolve(["model": ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] ?? ""])
        #else
        var info = utsname()
        guard uname(&info) == 0 else {
            return call.reject("uname failed: \(String(cString: strerror(errno)))", "internal")
        }
        call.resolve(["model": withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }])
        #endif
    }
    /// The volume is only true, and only said again as it changes, while this app's own audio session is active:
    /// it mixes, so nothing else playing stops. Off the main thread, which making it active can hold.
    @objc func deviceVolume(_ call: CAPPluginCall) {
        audio.async { [weak self] in
            guard let self else { return call.reject("the app closed while the volume was read", "internal") }
            let session = AVAudioSession.sharedInstance()
            do {
                try session.setActive(true)
            } catch {
                return call.reject(error.localizedDescription, nil, error, ["trace": trace(error)])
            }
            if self.loud == nil {
                self.loud = session.observe(\.outputVolume) { [weak self] s, _ in
                    self?.notifyListeners("deviceVolume", data: ["level": s.outputVolume])
                }
            }
            call.resolve(["level": session.outputVolume])
        }
    }
    @objc func doNotDisturb(_ call: CAPPluginCall) {
        call.resolve(["state": "unavailable"])
    }
}

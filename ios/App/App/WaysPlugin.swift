// The shell's side of src/native-ways.ts: the ways in. A link that reaches the app (a tag, a widget,
// a quick action, the Control Center button, Siri, another app) goes to the page unread as
// `open { url }`, kept until the page takes it. The page reads it (src/link.ts).
import Capacitor
import CoreNFC
import Foundation
import UIKit
import WidgetKit

@objc(WaysPlugin)
public class WaysPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WaysPlugin"
    public let jsName = "Ways"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "practices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "nfc", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeTag", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        // Capacitor holds a link that started the app until plugins are loaded
        for name in [Notification.Name.capacitorOpenURL, .capacitorOpenUniversalLink] {
            NotificationCenter.default.addObserver(self, selector: #selector(linked(_:)), name: name, object: nil)
        }
        // a list the widget could not read is said here, where a person sees it
        do { _ = try Practices.read() } catch {
            notifyListeners(
                "problem", data: ["doing": "read your practices for the widget", "error": "\(error)"],
                retainUntilConsumed: true)
        }
        Task { @MainActor [weak self] in
            Arrived.handler = { arrived in
                switch arrived {
                case .success(let url): self?.open(url)
                case .failure(let why): self?.problem(why.localizedDescription)
                }
            }
        }
    }

    /// The practices as they are now: everything that shows them is redrawn.
    @objc func practices(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("practices: no list", "internal") }
        do {
            let list = try JSONDecoder().decode([Listed].self, from: Data(json.utf8))
            try Practices.keep(json)
            DispatchQueue.main.async {
                self.show(list)
                call.resolve()
            }
        } catch {
            call.reject("\(error)", "internal", error, ["trace": "\(error)\n" + Thread.callStackSymbols.joined(separator: "\n")])
        }
    }

    private func show(_ list: [Listed]) {
        WidgetCenter.shared.reloadAllTimelines()
        if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        // the names Siri hears
        Voice.updateAppShortcutParameters()
        // the icon's long press
        UIApplication.shared.shortcutItems = list.prefix(4).map {
            UIApplicationShortcutItem(
                type: "practice", localizedTitle: $0.name, localizedSubtitle: $0.duration,
                icon: UIApplicationShortcutIcon(type: .play), userInfo: ["id": $0.id as NSString])
        }
    }

    // ---------- tags ----------
    private var writing: TagWriter?

    @objc func nfc(_ call: CAPPluginCall) {
        call.resolve(["state": NFCNDEFReaderSession.readingAvailable ? "on" : "none"])
    }
    @objc func writeTag(_ call: CAPPluginCall) {
        guard let url = call.getString("url").flatMap({ URL(string: $0) }) else {
            return call.reject("writeTag: no url", "internal")
        }
        DispatchQueue.main.async {
            self.writing?.cancel()
            self.writing = TagWriter(url: url, call: call)
            self.writing?.start()
        }
    }
    @objc private func linked(_ note: Notification) {
        guard let url = (note.object as? [String: Any])?["url"] as? URL else {
            return problem("it has no address")
        }
        open(url)
    }

    private func problem(_ why: String) {
        notifyListeners("problem", data: ["doing": "open a link", "error": why, "quiet": true], retainUntilConsumed: true)
    }

    private func open(_ url: URL) {
        guard url.scheme == "https" else { return problem("it is not an https address") }
        notifyListeners("open", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }
}

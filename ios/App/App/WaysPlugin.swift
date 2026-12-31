// The shell's side of src/native-ways.ts: the ways in. A link that reaches the app (a tag, a widget,
// a quick action, the Control Center button, Siri, another app) goes to the page unread as
// `open { url }`, kept until the page takes it. The page reads it (src/link.ts).
import Capacitor
import Foundation
import UIKit

@objc(WaysPlugin)
public class WaysPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WaysPlugin"
    public let jsName = "Ways"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "practices", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        // Capacitor holds a link that started the app until plugins are loaded
        for name in [Notification.Name.capacitorOpenURL, .capacitorOpenUniversalLink] {
            NotificationCenter.default.addObserver(self, selector: #selector(linked(_:)), name: name, object: nil)
        }
        Task { @MainActor [weak self] in
            Arrived.handler = { url in self?.open(url) }
        }
    }

    /// The practices as they are now: everything that shows them is redrawn.
    @objc func practices(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("practices: no list", "internal") }
        do {
            let list = try JSONDecoder().decode([Listed].self, from: Data(json.utf8))
            DispatchQueue.main.async {
                self.show(list)
                call.resolve()
            }
        } catch {
            call.reject("\(error)", "internal", error, ["trace": "\(error)\n" + Thread.callStackSymbols.joined(separator: "\n")])
        }
    }

    private func show(_ list: [Listed]) {
        // the icon's long press
        UIApplication.shared.shortcutItems = list.prefix(4).map {
            UIApplicationShortcutItem(
                type: "practice", localizedTitle: $0.name, localizedSubtitle: $0.duration,
                icon: UIApplicationShortcutIcon(type: .play), userInfo: ["id": $0.id as NSString])
        }
    }

    @objc private func linked(_ note: Notification) {
        guard let url = (note.object as? [String: Any])?["url"] as? URL else {
            return CAPLog.print("Ways: a link arrived with no address")
        }
        open(url)
    }

    private func open(_ url: URL) {
        guard url.scheme == "https" else { return }
        notifyListeners("open", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }
}

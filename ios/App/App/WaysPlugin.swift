// The shell's side of src/native-ways.ts: the ways in. A link that reaches the app (a tag, a widget,
// a quick action, the Control Center button, Siri, another app) goes to the page unread as
// `open { url }`, kept until the page takes it. The page reads it (src/link.ts).
import Capacitor
import Foundation

@objc(WaysPlugin)
public class WaysPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WaysPlugin"
    public let jsName = "Ways"
    public let pluginMethods: [CAPPluginMethod] = []

    override public func load() {
        // Capacitor holds a link that started the app until plugins are loaded
        for name in [Notification.Name.capacitorOpenURL, .capacitorOpenUniversalLink] {
            NotificationCenter.default.addObserver(self, selector: #selector(linked(_:)), name: name, object: nil)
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

// The web view, with the app's own plugin (NativePlugin) registered on its bridge.
import Capacitor
import UIKit

class BridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativePlugin())
        bridge?.registerPluginInstance(WaysPlugin())
        bridge?.registerPluginInstance(SitPlugin())
    }
}

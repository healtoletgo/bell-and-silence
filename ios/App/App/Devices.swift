// The shell's side of your devices (DESIGN.md, "Devices"; src/native.ts `Shell`): this device said
// to be here and the others found, by Bonjour (`_bellsilence._tcp`, the instance name its id, the TXT
// record only {v}); a listener (port 8742, the next free one if it is taken) that serves only
// /window and /sync, each request handed to the page and its answer returned; a POST to another's
// /sync; and Scan, a QR code read by the camera. The exchange itself is the page's: nothing here
// reads what passes through. Its port, cap, waits, routes and the window's CSP are the desktop
// app's (desktop/shell.ts), kept the same by hand: two languages, one table.
import AVFoundation
import Capacitor
import Foundation
import Network
import UIKit

final class DevicesShell {
    /// the named port, and how many after it are tried when it is taken
    private static let port: UInt16 = 8742
    private static let tries: UInt16 = 20
    /// a body over this is refused before it is read; and all bodies held at once (a phone's memory is the app's life)
    private static let cap = 64 << 20
    /// how long the page has to answer a request, and another device to answer one
    private static let waitS: TimeInterval = 30
    /// how long another device has to take a connection: one asleep or gone is passed over quickly
    private static let connectS: TimeInterval = 4
    private static let type = "_bellsilence._tcp"
    private static let csp =
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

    private let queue = DispatchQueue(label: "devices")
    private var listener: NWListener?
    private var listening: [(Result<UInt16, Error>) -> Void] = []
    private var browser: NWBrowser?
    /// what each device found was last heard at, by id (told again to a page loaded again)
    private var found: [String: [String]] = [:]
    /// the requests handed to the page, waiting for its answer, by number
    private var asked = 0
    private var waiting: [Int: (Data?) -> Void] = [:]
    /// the bytes of the requests being read or answered now (refused past the cap, all together)
    private var held = 0
    /// the devices on the network now, by id (a resolve finished after one is gone does not bring it back)
    private var present = Set<String>()
    /// how the page hears: a request (n, path, body), and a device found
    var tell: (String, [String: Any]) -> Void = { _, _ in }
    /// what the system calls this device, and its kind: read once, on the main thread, where they are read
    private let name: String
    private let kind: String
    private let session: URLSession

    init() {
        name = UIDevice.current.name
        kind = UIDevice.current.userInterfaceIdiom == .pad ? "tablet" : "phone"
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = Self.waitS
        config.waitsForConnectivity = false
        session = URLSession(configuration: config)
        // out of front, no one is looked for (the page asks again when it is back)
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [weak self] _ in
            guard let self else { return }
            self.queue.async { self.stopLooking() }
        }
    }

    // ---------- serve ----------
    /// Listen on the named port, or the next free one; `done` once listening (or not).
    func serve(_ done: @escaping (Result<UInt16, Error>) -> Void) {
        queue.async {
            if let l = self.listener, let p = l.port, l.state == .ready { return done(.success(p.rawValue)) }
            if let l = self.listener, case .waiting = l.state { return done(.failure(Self.notAllowed)) }
            self.listening.append(done)
            if self.listener == nil { self.listen(Self.port) }
        }
    }
    private func listen(_ p: UInt16) {
        // IPv4, as its addresses are: a port another app holds on IPv4 is taken, not shared beside it on IPv6
        let params = NWParameters.tcp
        if let ip = params.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options { ip.version = .v4 }
        params.allowLocalEndpointReuse = true
        // quiet: the error's words add nothing; it is said as "this device cannot listen"
        guard let port = NWEndpoint.Port(rawValue: p), let l = try? NWListener(using: params, on: port) else {
            return settle(.failure(DevicesError("this device cannot listen")))
        }
        // what it says (Bonjour) is set before it starts: set on a listener already started, it is not said
        l.service = service
        l.newConnectionHandler = { [weak self] c in self?.take(c) }
        l.stateUpdateHandler = { [weak self] state in
            // a listener let go (said anew) is not heard
            guard let self, self.listener === l else { return }
            switch state {
            case .ready: self.settle(.success(p))
            // the local network not allowed (the person said no): said, and the listener kept for when it is
            case .waiting: self.settle(.failure(Self.notAllowed))
            case .failed(let err):
                l.cancel()
                self.listener = nil
                if case .posix(.EADDRINUSE) = err, p < Self.port + Self.tries { self.listen(p + 1) } else { self.settle(.failure(err)) }
            default: break
            }
        }
        listener = l
        l.start(queue: queue)
    }
    private static let notAllowed = DevicesError("the local network is not allowed (Settings, Bell & Silence)")
    private func settle(_ r: Result<UInt16, Error>) {
        let all = listening
        listening = []
        for f in all { f(r) }
    }

    /// One request: read to the end of its head and its body (refused past the cap), handed to the page, answered, closed.
    private func take(_ c: NWConnection) {
        c.start(queue: queue)
        // one that sends nothing, or trickles, is let go
        queue.asyncAfter(deadline: .now() + 2 * Self.waitS) { c.cancel() }
        var got = Data()
        var reserved = 0
        func more() {
            c.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, end, err in
                guard let self else { return c.cancel() }
                if let data { got.append(data) }
                if err != nil { return c.cancel() }
                guard let head = got.range(of: Data("\r\n\r\n".utf8)) else {
                    if end || got.count > 16 << 10 { return self.reply(c, 400) }
                    return more()
                }
                let lines = String(decoding: got[..<head.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
                let first = (lines.first ?? "").split(separator: " ")
                var headers: [String: String] = [:]
                for l in lines.dropFirst() {
                    if let i = l.firstIndex(of: ":") {
                        headers[l[..<i].lowercased()] = l[l.index(after: i)...].trimmingCharacters(in: .whitespaces)
                    }
                }
                let method = first.count > 1 ? String(first[0]) : ""
                let path = first.count > 1 ? String(first[1].split(separator: "?").first ?? "") : ""
                let length = Int(headers["content-length"] ?? "0") ?? -1
                if length < 0 || length > Self.cap { return self.reply(c, 400) }
                if reserved == 0 && length > 0 {
                    if self.held + length > Self.cap { return self.reply(c, 400) }
                    reserved = length
                    self.held += length
                    c.stateUpdateHandler = { [weak self] state in
                        if case .cancelled = state { self?.held -= reserved }
                    }
                }
                let body = got[head.upperBound...]
                if body.count < length {
                    if end { return self.reply(c, 400) }
                    return more()
                }
                self.handle(c, method, path, headers["content-type"], Data(body.prefix(length)))
            }
        }
        more()
    }
    private func handle(_ c: NWConnection, _ method: String, _ path: String, _ type: String?, _ body: Data) {
        if method == "GET" && path == "/window" {
            ask("/window", Data()) { [weak self] html in
                guard let html else { return self?.reply(c, 404) ?? () }
                self?.reply(c, 200, [
                    "content-type": "text/html; charset=utf-8",
                    "content-security-policy": Self.csp,
                    "cache-control": "no-store",
                    "x-content-type-options": "nosniff",
                ], html)
            }
        // only a body sent as bytes: any other web page's POST would need a preflight, which no CORS answers
        } else if method == "POST" && path == "/sync" && type == "application/octet-stream" {
            // quiet: a body that does not open is refused with no word of why
            ask("/sync", body) { [weak self] out in
                guard let out else { return self?.reply(c, 400) ?? () }
                self?.reply(c, 200, ["content-type": "application/octet-stream"], out)
            }
        } else {
            reply(c, 404)
        }
    }
    private func reply(_ c: NWConnection, _ status: Int, _ headers: [String: String] = [:], _ body: Data = Data()) {
        let said = [200: "OK", 400: "Bad Request", 404: "Not Found"][status] ?? ""
        var head = "HTTP/1.1 \(status) \(said)\r\ncontent-length: \(body.count)\r\nconnection: close\r\n"
        for (k, v) in headers { head += "\(k): \(v)\r\n" }
        var out = Data((head + "\r\n").utf8)
        out.append(body)
        c.send(content: out, isComplete: true, completion: .contentProcessed { _ in c.cancel() })
    }
    /// A request handed to the page, and its answer (nil: refused, or not answered in time).
    private func ask(_ path: String, _ body: Data, _ done: @escaping (Data?) -> Void) {
        asked += 1
        let n = asked
        waiting[n] = done
        tell("request", ["n": n, "path": path, "body": body.base64EncodedString()])
        queue.asyncAfter(deadline: .now() + Self.waitS) { [weak self] in self?.waiting.removeValue(forKey: n)?(nil) }
    }
    /// The page's answer to request `n` (nil: refused).
    func answer(_ n: Int, _ body: Data?) {
        queue.async { self.waiting.removeValue(forKey: n)?(body) }
    }

    // ---------- say and find ----------
    /// Say this device is here (once listening); what it is called, its kind, and where it can be called.
    func say(id: String, v: Int, _ done: @escaping (Result<[String: Any], Error>) -> Void) {
        serve { [weak self] r in
            guard let self else { return }
            switch r {
            case .failure(let err): done(.failure(err))
            case .success(let port):
                let service = NWListener.Service(name: id, type: Self.type, txtRecord: NWTXTRecord(["v": String(v)]))
                let me = { (at: UInt16) in
                    done(.success(["name": self.name, "kind": self.kind, "addresses": Self.ipv4s().map { "\($0):\(at)" }]))
                }
                if self.service?.name == id && self.said == v { return me(port) }
                // said anew: the listener started again on its port, saying it
                self.service = service
                self.said = v
                self.listener?.cancel()
                self.listener = nil
                self.listening.append { r in
                    switch r {
                    case .success(let at): me(at)
                    case .failure(let err): done(.failure(err))
                    }
                }
                self.listen(port)
            }
        }
    }
    private var said = -1
    /// what the listener says (Bonjour): set on say, before the listener starts
    private var service: NWListener.Service?
    /// This device's IPv4 addresses on its Wi-Fi and Ethernet (en*: not the cellular network, a VPN or its loopback; nor a link-local one).
    private static func ipv4s() -> [String] {
        var out: [String] = []
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0, let first = list else { return out }
        defer { freeifaddrs(list) }
        for p in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let a = p.pointee
            guard let addr = a.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET), String(cString: a.ifa_name).hasPrefix("en"),
                  (a.ifa_flags & UInt32(IFF_UP)) != 0 else { continue }
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                let ip = String(cString: host)
                if !ip.hasPrefix("169.254.") && !out.contains(ip) { out.append(ip) }
            }
        }
        return out
    }

    /// Browse for the others, once asked; a page loaded again is told of each already found.
    func find() {
        queue.async {
            if self.browser != nil {
                for (id, addresses) in self.found { self.tell("found", ["id": id, "addresses": addresses]) }
                return
            }
            self.browse()
        }
    }
    /// Stop looking; what was found stays, so that devices joined are still synced with.
    private func stopLooking() {
        browser?.cancel()
        browser = nil
        present.removeAll()
    }
    /// Stop saying this device is here, and stop looking: say and find begin again.
    func rest(_ done: @escaping () -> Void) {
        queue.async {
            self.stopLooking()
            self.found.removeAll()
            self.listener?.cancel()
            self.listener = nil
            self.service = nil
            self.said = -1
            self.settle(.failure(DevicesError("stopped")))
            done()
        }
    }
    /// Browsing, started again a few seconds after it fails.
    private func browse() {
        let b = NWBrowser(for: .bonjour(type: Self.type, domain: nil), using: .tcp)
        b.browseResultsChangedHandler = { [weak self] _, changes in
            guard let self else { return }
            for change in changes {
                switch change {
                case .added(let r):
                    if case .service(let id, _, _, _) = r.endpoint { self.present.insert(id) }
                    self.resolve(r.endpoint)
                case .changed(_, let r, _): self.resolve(r.endpoint)
                case .removed(let r):
                    if case .service(let id, _, _, _) = r.endpoint {
                        self.present.remove(id)
                        self.found[id] = nil
                        // a device gone from the network is found with no address: it is absent until it says it is here again
                        self.tell("found", ["id": id, "addresses": [String]()])
                    }
                default: break
                }
            }
        }
        b.stateUpdateHandler = { [weak self] state in
            guard let self, case .failed = state else { return }
            b.cancel()
            self.browser = nil
            self.queue.asyncAfter(deadline: .now() + 5) { if self.browser == nil { self.browse() } }
        }
        self.browser = b
        b.start(queue: self.queue)
    }
    /// Where a device found can be called: its IPv4 address and port, by a connection made and let go.
    private func resolve(_ endpoint: NWEndpoint) {
        guard case .service(let id, _, _, _) = endpoint else { return }
        let params = NWParameters.tcp
        if let ip = params.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options { ip.version = .v4 }
        let c = NWConnection(to: endpoint, using: params)
        c.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                if self?.present.contains(id) == true, case .hostPort(let host, let port) = c.currentPath?.remoteEndpoint,
                   case .ipv4(let a) = host {
                    let ip = "\(a)".split(separator: "%").first.map(String.init) ?? "\(a)"
                    let addresses = ["\(ip):\(port.rawValue)"]
                    if self?.found[id] != addresses {
                        self?.found[id] = addresses
                        self?.tell("found", ["id": id, "addresses": addresses])
                    }
                }
                c.cancel()
            case .failed, .waiting: c.cancel()
            default: break
            }
        }
        c.start(queue: queue)
        queue.asyncAfter(deadline: .now() + 4) { c.cancel() }
    }

    // ---------- post ----------
    /// POST a body to another device's /sync (an address: IPv4 and port), and its answer (refused past the cap).
    func post(_ address: String, _ body: Data, _ done: @escaping (Result<Data, Error>) -> Void) {
        guard address.range(of: #"^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d):[1-9]\d{0,4}$"#, options: .regularExpression) != nil,
              let url = URL(string: "http://\(address)/sync") else { return done(.failure(DevicesError("not an address"))) }
        var rq = URLRequest(url: url)
        rq.httpMethod = "POST"
        rq.setValue("application/octet-stream", forHTTPHeaderField: "content-type")
        rq.httpBody = body
        let task = session.dataTask(with: rq)
        let answer = Answer(cap: Self.cap, done)
        task.delegate = answer
        task.resume()
        // asleep or gone: passed over after a few seconds, not the whole wait for an answer
        queue.asyncAfter(deadline: .now() + Self.connectS) {
            if task.countOfBytesSent == 0 && task.state == .running {
                answer.absent = true
                task.cancel()
            }
        }
    }
}

/// Another device's answer to a POST, as it comes: its bytes (cancelled past the cap), then done, said in the desktop app's words.
private final class Answer: NSObject, URLSessionDataDelegate {
    private let cap: Int
    private var done: ((Result<Data, Error>) -> Void)?
    private var data = Data()
    private var status = 0
    /// cancelled for not taking the connection in time
    var absent = false

    init(cap: Int, _ done: @escaping (Result<Data, Error>) -> Void) {
        self.cap = cap
        self.done = done
    }
    func urlSession(_: URLSession, dataTask: URLSessionDataTask, didReceive rs: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        status = (rs as? HTTPURLResponse)?.statusCode ?? 0
        completionHandler(rs.expectedContentLength > Int64(cap) ? .cancel : .allow)
    }
    func urlSession(_: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
        data.append(chunk)
        if data.count > cap { dataTask.cancel() }
    }
    func urlSession(_: URLSession, task _: URLSessionTask, didCompleteWithError err: Error?) {
        guard let done else { return }
        self.done = nil
        if let err {
            let code = (err as? URLError)?.code
            if absent || [.cannotConnectToHost, .networkConnectionLost, .notConnectedToInternet, .cannotFindHost].contains(code) {
                return done(.failure(DevicesError("it is not there")))
            }
            if code == .timedOut { return done(.failure(DevicesError("it did not answer"))) }
            if data.count > cap { return done(.failure(DevicesError("too large"))) }
            return done(.failure(err))
        }
        guard status == 200 else { return done(.failure(DevicesError("it answered \(status)"))) }
        done(.success(data))
    }
}

struct DevicesError: LocalizedError {
    let errorDescription: String?
    init(_ s: String) { errorDescription = s }
}

// ---------- Scan ----------
/// The camera, reading the first QR code it sees; Cancel to close it without one (nil); no camera to read with, an error.
final class ScanController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let capture = AVCaptureSession()
    /// the camera started and stopped on one queue of its own, never at once
    private let cameraQueue = DispatchQueue(label: "scan")
    private var done: ((Result<String?, Error>) -> Void)?

    init(_ done: @escaping (Result<String?, Error>) -> Void) {
        self.done = done
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }
    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    /// Whether this device has a camera to scan with (the Simulator has none).
    static var hasCamera: Bool { AVCaptureDevice.default(for: .video) != nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        // quiet: a camera that cannot be opened is said as no camera
        guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera),
              capture.canAddInput(input) else { return noCamera() }
        capture.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard capture.canAddOutput(output) else { return noCamera() }
        capture.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        let preview = AVCaptureVideoPreviewLayer(session: capture)
        preview.videoGravity = .resizeAspectFill
        preview.frame = view.layer.bounds
        view.layer.addSublayer(preview)
        let cancel = UIButton(type: .system)
        cancel.setTitle("Cancel", for: .normal)
        cancel.setTitleColor(.white, for: .normal)
        cancel.titleLabel?.font = .systemFont(ofSize: 17)
        cancel.translatesAutoresizingMaskIntoConstraints = false
        cancel.addAction(UIAction { [weak self] _ in self?.finish(.success(nil)) }, for: .touchUpInside)
        view.addSubview(cancel)
        NSLayoutConstraint.activate([
            cancel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            cancel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
        ])
        // what to point it at, over the picture
        let words = UILabel()
        words.text = "On your other device, open Bell & Silence, press ⋯, then Sync, then +. Point this at the code there."
        words.numberOfLines = 0
        words.textAlignment = .center
        words.textColor = .white
        words.font = .preferredFont(forTextStyle: .body)
        words.adjustsFontForContentSizeCategory = true
        words.shadowColor = .black
        words.shadowOffset = CGSize(width: 0, height: 1)
        words.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(words)
        NSLayoutConstraint.activate([
            words.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
            words.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            words.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
        ])
        cameraQueue.async { self.capture.startRunning() }
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        view.layer.sublayers?.first { $0 is AVCaptureVideoPreviewLayer }?.frame = view.layer.bounds
    }
    func metadataOutput(_: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from _: AVCaptureConnection) {
        guard let text = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue else { return }
        finish(.success(text))
    }
    /// No camera to read with: said, once it is shown (it is closed as it opens).
    private func noCamera() {
        DispatchQueue.main.async { self.finish(.failure(DevicesError("this device has no camera"))) }
    }
    private func finish(_ r: Result<String?, Error>) {
        guard let done else { return }
        self.done = nil
        cameraQueue.async { self.capture.stopRunning() }
        dismiss(animated: true) { done(r) }
    }
}

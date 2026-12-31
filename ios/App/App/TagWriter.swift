// One wait for a tag, to write a link on it, in Apple's sheet. How it ended is told to the call once,
// with a code (src/link.ts, tagRefusal). The tag is not locked.
import Capacitor
import CoreNFC
import Foundation

final class TagWriter: NSObject, NFCNDEFReaderSessionDelegate {
    private let url: URL
    private var call: CAPPluginCall?
    private var session: NFCNDEFReaderSession?

    init(url: URL, call: CAPPluginCall) {
        self.url = url
        self.call = call
    }

    /// On the main queue, where the session also calls back.
    func start() {
        guard NFCNDEFReaderSession.readingAvailable else { return refuse("none", "this device has no NFC") }
        session = NFCNDEFReaderSession(delegate: self, queue: .main, invalidateAfterFirstRead: false)
        session?.alertMessage = "Hold the top of your iPhone to the tag."
        session?.begin()
    }

    func cancel() {
        refuse("declined", "declined")
        session?.invalidate()
    }

    private func refuse(_ code: String, _ words: String, _ data: [String: Any] = [:]) {
        call?.reject(words, code, nil, data)
        call = nil
    }

    /// Refused: the sheet says it could not, the card says why.
    private func stop(_ code: String, _ words: String, _ data: [String: Any] = [:]) {
        refuse(code, words, data)
        session?.invalidate(errorMessage: "Not written.")
    }

    /// A tag that was lost says so; every other failure gives its own reason.
    private func stop(_ error: Error) {
        let lost: [NFCReaderError.Code] = [.readerTransceiveErrorTagConnectionLost, .readerTransceiveErrorTagNotConnected]
        if let code = (error as? NFCReaderError)?.code, lost.contains(code) { return stop("moved", "\(error)") }
        call?.reject(error.localizedDescription, nil, error, ["trace": "\(error)"])
        call = nil
        session?.invalidate(errorMessage: "Not written.")
    }

    func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {}

    func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
        guard tags.count == 1, let tag = tags.first else { return stop("many", "more than one tag") }
        guard let record = NFCNDEFPayload.wellKnownTypeURIPayload(url: url) else {
            return stop("internal", "no record can be made of \(url)")
        }
        let message = NFCNDEFMessage(records: [record])
        session.connect(to: tag) { error in
            if let error { return self.stop(error) }
            tag.queryNDEFStatus { status, holds, error in
                if let error { return self.stop(error) }
                switch status {
                case .notSupported: return self.stop("format", "not NDEF")
                case .readOnly: return self.stop("locked", "locked")
                default: break
                }
                if holds < message.length { return self.stop("small", "too small", ["holds": holds, "needs": message.length]) }
                tag.writeNDEF(message) { error in
                    if let error { return self.stop(error) }
                    self.call?.resolve()
                    self.call = nil
                    session.alertMessage = "Written."
                    session.invalidate()
                }
            }
        }
    }

    func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        switch (error as? NFCReaderError)?.code {
        case .readerSessionInvalidationErrorUserCanceled: refuse("declined", "declined")
        case .readerSessionInvalidationErrorSessionTimeout: refuse("none", "no tag found")
        default:
            // after a write or a refusal of ours there is no call left to tell
            refuse("internal", "\(error.localizedDescription)", ["trace": "\(error)"])
        }
    }
}

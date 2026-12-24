import Foundation
#if canImport(UIKit) && canImport(VisionKit) && canImport(AVFoundation)
import UIKit
import VisionKit
import AVFoundation

/// Result of one scan. Plain values only: no UIImage, no Data, so nothing heavy outlives the call.
enum ScanOutcome {
    struct Page {
        let handle: String
        let uri: String
        let mime: String
        let byteSize: Int
        let widthPx: Int
        let heightPx: Int
        let exifOrientation: Int
    }
    case completed(pages: [Page], durationMs: Int)
    case cancelled
    /// `code` is one of the TypeScript `CaptureErrorCode` names. Never a message: platform errors can carry paths.
    case failed(code: String)
}

struct DeviceCapability {
    let supported: Bool
    /// "SIMULATOR", "OS_TOO_OLD" or "NO_CAMERA" when `supported` is false.
    let reason: String?
    let osMajor: Int
    /// "AUTHORIZED", "DENIED", "RESTRICTED" or "NOT_DETERMINED". Read without prompting.
    let cameraPermission: String
}

/// VisionKit document scanner, without any Expo type, so the real iOS SDK can type-check it on a Mac (see Tests/README.md).
/// No enhancement, resize, crop or metadata edit is added here: pages are the bitmaps `VNDocumentCameraScan` returns, serialised once.
final class DocumentScannerCore {
    private let store: PageStore
    private var active: ScanSession?

    init(store: PageStore = PageStore()) { self.store = store }

    // MARK: capability

    func capability() -> DeviceCapability {
        let major = ProcessInfo.processInfo.operatingSystemVersion.majorVersion
        let permission = Self.permissionName(AVCaptureDevice.authorizationStatus(for: .video))
        if !ScanPolicy.isOSSupported(major: major) {
            return DeviceCapability(supported: false, reason: "OS_TOO_OLD", osMajor: major, cameraPermission: permission)
        }
        #if targetEnvironment(simulator)
        return DeviceCapability(supported: false, reason: "SIMULATOR", osMajor: major, cameraPermission: permission)
        #else
        // `isSupported` is false without a camera and in an iOS app running on a Mac.
        let ok = VNDocumentCameraViewController.isSupported
        return DeviceCapability(supported: ok, reason: ok ? nil : "NO_CAMERA", osMajor: major, cameraPermission: permission)
        #endif
    }

    static func permissionName(_ s: AVAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "AUTHORIZED"
        case .denied: return "DENIED"
        case .restricted: return "RESTRICTED"
        case .notDetermined: return "NOT_DETERMINED"
        @unknown default: return "DENIED" // never report a permission that was not proven
        }
    }

    // MARK: scan

    /// `presenter` is asked for the top view controller on the main thread. `completion` is called exactly once, on the main thread.
    func scan(requestId: String, mode: String, maxPages: Int, format: ScanPolicy.PageFormat, presenter: @escaping () -> UIViewController?, completion: @escaping (ScanOutcome) -> Void) {
        DispatchQueue.main.async {
            guard ScanPolicy.isValidRequestId(requestId), maxPages >= 1 else { return completion(.failed(code: "INTERNAL")) }
            // Defence in depth: TypeScript refuses first; a call that reaches native with a non-document mode is still refused.
            guard ScanPolicy.isNativeScannerAllowed(mode: mode) else { return completion(.failed(code: "SCANNER_NOT_ALLOWED_FOR_MODE")) }
            guard self.active == nil else { return completion(.failed(code: "INTERNAL")) }
            let cap = self.capability()
            guard cap.supported else { return completion(.failed(code: cap.reason == "OS_TOO_OLD" ? "DEVICE_UNSUPPORTED" : "SCANNER_UNAVAILABLE")) }
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized:
                self.present(requestId: requestId, maxPages: maxPages, format: format, presenter: presenter, completion: completion)
            case .notDetermined:
                // The system prompt uses NSCameraUsageDescription (localised ar, en, fr, es by the config plugin).
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        if granted { self.present(requestId: requestId, maxPages: maxPages, format: format, presenter: presenter, completion: completion) }
                        else { completion(.failed(code: "PERMISSION_DENIED")) }
                    }
                }
            case .denied, .restricted:
                // iOS never asks again: the person has to use Settings. Reported as BLOCKED so the UI shows that path.
                completion(.failed(code: "PERMISSION_BLOCKED"))
            @unknown default:
                completion(.failed(code: "PERMISSION_BLOCKED"))
            }
        }
    }

    private func present(requestId: String, maxPages: Int, format: ScanPolicy.PageFormat, presenter: () -> UIViewController?, completion: @escaping (ScanOutcome) -> Void) {
        guard let host = presenter() else { return completion(.failed(code: "SCANNER_UNAVAILABLE")) }
        let started = Date()
        let vc = VNDocumentCameraViewController()
        let session = ScanSession(requestId: requestId, maxPages: maxPages, format: format, store: store, started: started, controller: vc) { [weak self] outcome in
            self?.active = nil
            completion(outcome)
        }
        vc.delegate = session
        vc.modalPresentationStyle = .fullScreen
        active = session
        host.present(vc, animated: true)
    }

    /// Dismisses the scanner (AbortSignal from TypeScript). The outcome is `.cancelled`.
    func cancel(requestId: String) {
        DispatchQueue.main.async {
            guard let s = self.active, s.requestId == requestId else { return }
            s.cancelFromHost()
        }
    }

    // MARK: temp files

    func release(requestId: String) throws {
        if let s = active, s.requestId == requestId { s.cancelFromHost() }
        try store.deleteRequest(requestId)
    }

    func discardPage(requestId: String, handle: String) throws { try store.deletePage(requestId: requestId, handle: handle) }

    @discardableResult
    func purgeStale(maxAgeMs: Int64) -> Int {
        store.purgeStale(nowMs: Int64(Date().timeIntervalSince1970 * 1000), maxAgeMs: maxAgeMs)
    }
}

/// Owns one presentation of `VNDocumentCameraViewController` and turns its delegate callbacks into a single `ScanOutcome`.
private final class ScanSession: NSObject, VNDocumentCameraViewControllerDelegate {
    let requestId: String
    private let maxPages: Int
    private let format: ScanPolicy.PageFormat
    private let store: PageStore
    private let started: Date
    private weak var controller: VNDocumentCameraViewController?
    private var finish: ((ScanOutcome) -> Void)?

    init(requestId: String, maxPages: Int, format: ScanPolicy.PageFormat, store: PageStore, started: Date, controller: VNDocumentCameraViewController, finish: @escaping (ScanOutcome) -> Void) {
        self.requestId = requestId; self.maxPages = maxPages; self.format = format; self.store = store; self.started = started
        self.controller = controller; self.finish = finish
    }

    private func complete(_ o: ScanOutcome) {
        guard let f = finish else { return } // exactly once
        finish = nil
        f(o)
    }

    func cancelFromHost() {
        let c = controller
        c?.dismiss(animated: true) { [weak self] in self?.complete(.cancelled) }
        if c == nil { complete(.cancelled) }
    }

    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
        controller.dismiss(animated: true) { [weak self] in self?.complete(.cancelled) }
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
        // The error text is never read or forwarded: it can carry file paths.
        controller.dismiss(animated: true) { [weak self] in self?.complete(.failed(code: "INTERNAL")) }
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        let count = scan.pageCount
        controller.dismiss(animated: true) { [weak self] in
            guard let self = self else { return }
            if count == 0 { return self.complete(.cancelled) }
            // Never silently drop pages of a document: too many pages is an error and nothing is written.
            if count > self.maxPages { return self.complete(.failed(code: "PAGE_LIMIT_EXCEEDED")) }
            // Encode off the main thread, one page at a time, so at most one decoded page image is alive at once.
            DispatchQueue.global(qos: .userInitiated).async {
                let outcome = self.writePages(scan: scan, count: count)
                DispatchQueue.main.async { self.complete(outcome) }
            }
        }
    }

    private func writePages(scan: VNDocumentCameraScan, count: Int) -> ScanOutcome {
        var pages: [ScanOutcome.Page] = []
        for i in 0..<count {
            var failure: String?
            autoreleasepool {
                let image = scan.imageOfPage(at: i)
                let data: Data?
                switch format {
                case .jpeg: data = image.jpegData(compressionQuality: CGFloat(ScanPolicy.jpegQuality))
                case .png: data = image.pngData()
                }
                guard let bytes = data, !bytes.isEmpty else { failure = "INTERNAL"; return }
                do {
                    let stored = try store.write(bytes, requestId: requestId, format: format)
                    pages.append(ScanOutcome.Page(
                        handle: stored.handle, uri: stored.url.absoluteString, mime: format.mime, byteSize: stored.byteSize,
                        widthPx: Int((image.size.width * image.scale).rounded()), heightPx: Int((image.size.height * image.scale).rounded()),
                        exifOrientation: ScanPolicy.exifOrientation(uiImageOrientationRaw: image.imageOrientation.rawValue)))
                } catch let e as PageStore.StoreError {
                    failure = (e == .writeFailed) ? "STORAGE_FULL" : "INTERNAL"
                } catch { failure = "INTERNAL" }
            }
            if let code = failure {
                try? store.deleteRequest(requestId) // no partial result
                return .failed(code: code)
            }
        }
        return .completed(pages: pages, durationMs: Int(Date().timeIntervalSince(started) * 1000))
    }
}
#endif

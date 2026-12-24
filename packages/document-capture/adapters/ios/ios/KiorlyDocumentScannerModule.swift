import ExpoModulesCore

/// Thin Expo bridge over `DocumentScannerCore`. No logic lives here: it maps plain values to dictionaries.
/// Lazy loading: JavaScript requires `KiorlyDocumentScanner` only on the first adapter call. Expo may construct the Swift class at start, but it holds no
/// VisionKit, camera or file object until a function is called (`DocumentScannerCore` and `PageStore` initialisers only store a path).
public final class KiorlyDocumentScannerModule: Module {
    private let core = DocumentScannerCore()

    public func definition() -> ModuleDefinition {
        Name("KiorlyDocumentScanner")

        AsyncFunction("getCapability") { () -> [String: Any] in
            let c = self.core.capability()
            var out: [String: Any] = ["supported": c.supported, "osMajor": c.osMajor, "cameraPermission": c.cameraPermission]
            if let r = c.reason { out["reason"] = r }
            return out
        }.runOnQueue(.main) // UIKit and AVFoundation state is read on the main thread

        AsyncFunction("scan") { [weak self] (requestId: String, mode: String, maxPages: Int, format: String, promise: Promise) in
            guard let self = self else { return promise.resolve(["status": "FAILED", "code": "INTERNAL"]) }
            let fmt = ScanPolicy.PageFormat(rawValue: format) ?? .jpeg
            self.core.scan(requestId: requestId, mode: mode, maxPages: maxPages, format: fmt, presenter: { [weak self] in
                self?.appContext?.utilities?.currentViewController()
            }, completion: { outcome in
                switch outcome {
                case .cancelled:
                    promise.resolve(["status": "CANCELLED"])
                case .failed(let code):
                    promise.resolve(["status": "FAILED", "code": code])
                case .completed(let pages, let durationMs):
                    let list: [[String: Any]] = pages.map { ["handle": $0.handle, "uri": $0.uri, "mime": $0.mime, "byteSize": $0.byteSize, "widthPx": $0.widthPx, "heightPx": $0.heightPx, "exifOrientation": $0.exifOrientation] }
                    promise.resolve(["status": "COMPLETED", "pages": list, "durationMs": durationMs])
                }
            })
        }

        AsyncFunction("cancel") { (requestId: String) in self.core.cancel(requestId: requestId) }
        AsyncFunction("release") { (requestId: String) in _ = try? self.core.release(requestId: requestId) }
        AsyncFunction("discardPage") { (requestId: String, handle: String) in _ = try? self.core.discardPage(requestId: requestId, handle: handle) }
        AsyncFunction("purgeStale") { (maxAgeMs: Int) -> Int in self.core.purgeStale(maxAgeMs: Int64(maxAgeMs)) }

        // Files of an interrupted request are removed by `purgeStale` (called by the adapter on first load) and by `release` on cancel or retake.
    }
}

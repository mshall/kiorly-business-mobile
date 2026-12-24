import Foundation
import UIKit

// Runs the REAL DocumentScannerCore on an iOS Simulator runtime (no app, no Expo, no camera). It proves what a simulator can prove:
// the iOS SDK APIs resolve, `capability()` reports SIMULATOR, a refused mode fails before any UI, and a document mode fails with the fallbackable
// SCANNER_UNAVAILABLE. It cannot show the scanner UI: VNDocumentCameraViewController needs a physical camera (see ../../DEVICE_TEST.md).
let core = DocumentScannerCore(store: PageStore(root: URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("kdc-sim-\(UUID().uuidString)")))
let c = core.capability()
print("capability supported=\(c.supported) reason=\(c.reason ?? "nil") osMajor=\(c.osMajor) camera=\(c.cameraPermission)")
var results: [String] = []
func label(_ o: ScanOutcome) -> String {
    switch o { case .failed(let code): return code; case .cancelled: return "CANCELLED"; case .completed: return "COMPLETED" }
}
core.scan(requestId: "req-sim-0001abcd", mode: "CLINICAL_ORIGINAL", maxPages: 5, format: .jpeg, presenter: { nil }) { o in
    results.append("CLINICAL_ORIGINAL -> \(label(o))")
    core.scan(requestId: "req-sim-0002abcd", mode: "DOCUMENT_SCAN", maxPages: 5, format: .jpeg, presenter: { nil }) { o2 in
        results.append("DOCUMENT_SCAN -> \(label(o2))")
    }
}
RunLoop.main.run(until: Date(timeIntervalSinceNow: 3))
print(results.joined(separator: "; "))
let ok = !c.supported && c.reason == "SIMULATOR" && results == ["CLINICAL_ORIGINAL -> SCANNER_NOT_ALLOWED_FOR_MODE", "DOCUMENT_SCAN -> SCANNER_UNAVAILABLE"]
print(ok ? "SIMULATOR SMOKE OK" : "SIMULATOR SMOKE FAILED")
exit(ok ? 0 : 1)

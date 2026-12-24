import Foundation

// Logic checks for ScanPolicy and PageStore. Foundation only: compiled and run on a Mac by Tests/run-logic-tests.sh, no device, no simulator, no Expo.
var failures = 0
var checks = 0
func check(_ cond: @autoclosure () -> Bool, _ name: String) { checks += 1; if !cond() { failures += 1; print("FAIL: \(name)") } }

@main struct LogicTests {
    static func main() {
        // mode gate: document modes only
        let documentModes = ["DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"]
        let refused = ["CLINICAL_ORIGINAL", "AESTHETICS_ORIGINAL", "CALIBRATED_3D_CAPTURE", "DICOM_ORIGINAL", "GENERIC_FILE_IMPORT", "", "document_scan", "UNKNOWN", "DOCUMENT_SCAN "]
        for m in documentModes { check(ScanPolicy.isNativeScannerAllowed(mode: m), "allows \(m)") }
        for m in refused { check(!ScanPolicy.isNativeScannerAllowed(mode: m), "refuses '\(m)'") }
        check(ScanPolicy.nativeScannerModes.count == 7, "exactly seven document modes")

        // OS gate
        check(!ScanPolicy.isOSSupported(major: 12), "iOS 12 refused")
        check(ScanPolicy.isOSSupported(major: 13), "iOS 13 allowed")
        check(ScanPolicy.isOSSupported(major: 27), "iOS 27 allowed")

        // request id: becomes a folder name
        check(ScanPolicy.isValidRequestId("abcdef0123456789"), "hex id ok")
        check(ScanPolicy.isValidRequestId("req_1234-abcd"), "dash underscore ok")
        for bad in ["", "short", "../../etc/passwd", "abc/defghij", "abc.defghij", "abcdefgh\u{0}", String(repeating: "a", count: 65), "abcdefgh ", "ابجدابجدابجد"] {
            check(!ScanPolicy.isValidRequestId(bad), "refuses request id '\(bad.prefix(12))'")
        }
        check(ScanPolicy.isValidHandle(String(repeating: "ab", count: 16)), "handle ok")
        check(!ScanPolicy.isValidHandle("../" + String(repeating: "a", count: 29)), "handle traversal refused")
        check(!ScanPolicy.isValidHandle(String(repeating: "A", count: 32)), "upper-case handle refused")

        // orientation to EXIF
        let expected: [Int: Int] = [0: 1, 4: 2, 1: 3, 5: 4, 6: 5, 3: 6, 7: 7, 2: 8]
        for (raw, exif) in expected { check(ScanPolicy.exifOrientation(uiImageOrientationRaw: raw) == exif, "orientation \(raw) -> \(exif)") }
        check(ScanPolicy.exifOrientation(uiImageOrientationRaw: 99) == 1, "unknown orientation reported upright")

        // stale selection
        let now: Int64 = 10_000_000
        let entries: [(name: String, modifiedAtMs: Int64)] = [("abcdef0123456789", now - 15 * 60 * 1000), ("fresh_request_01", now - 1000), ("not a request!", 0), ("../escape-folder", 0)]
        let stale = ScanPolicy.staleRequestFolders(entries, nowMs: now, maxAgeMs: 15 * 60 * 1000)
        check(stale == ["abcdef0123456789"], "only old, valid-named folders are stale (got \(stale))")

        // file names carry no document information
        check(ScanPolicy.pageFileName(handle: String(repeating: "0", count: 32), format: .jpeg) == String(repeating: "0", count: 32) + ".jpg", "jpg name")
        check(ScanPolicy.PageFormat.png.mime == "image/png" && ScanPolicy.PageFormat.jpeg.mime == "image/jpeg", "mime")

        // PageStore on a private temp root
        let root = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("kdc-logic-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let store = PageStore(root: root)
        let rid = "request-0001abcd"
        do {
            let a = try store.write(Data([1, 2, 3, 4]), requestId: rid, format: .jpeg)
            let b = try store.write(Data([5, 6]), requestId: rid, format: .png)
            check(a.byteSize == 4 && b.byteSize == 2, "sizes")
            check(a.handle != b.handle && ScanPolicy.isValidHandle(a.handle), "random distinct handles")
            check(FileManager.default.fileExists(atPath: a.url.path), "file written")
            check(a.url.path.hasPrefix(root.path), "inside the private root")
            check((try? Data(contentsOf: a.url)) == Data([1, 2, 3, 4]), "bytes are stored unchanged")
            try store.deletePage(requestId: rid, handle: a.handle)
            check(!FileManager.default.fileExists(atPath: a.url.path), "retake deletes the page")
            check(FileManager.default.fileExists(atPath: b.url.path), "other page kept")
            try store.deletePage(requestId: rid, handle: a.handle) // idempotent
            try store.deleteRequest(rid)
            check(!FileManager.default.fileExists(atPath: root.appendingPathComponent(rid).path), "release deletes the folder")
            try store.deleteRequest(rid) // idempotent
        } catch { check(false, "unexpected throw \(error)") }
        check((try? store.write(Data([1]), requestId: "../x", format: .jpeg)) == nil, "traversal write refused")
        check((try? store.deletePage(requestId: rid, handle: "../../x")) == nil, "traversal delete refused")

        // purge: age rule on real folders
        do {
            _ = try store.write(Data([9]), requestId: "old-request-0001", format: .jpeg)
            _ = try store.write(Data([9]), requestId: "new-request-0001", format: .jpeg)
            let oldFolder = root.appendingPathComponent("old-request-0001")
            try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSinceNow: -3600)], ofItemAtPath: oldFolder.path)
            let n = store.purgeStale(nowMs: Int64(Date().timeIntervalSince1970 * 1000), maxAgeMs: 15 * 60 * 1000)
            check(n == 1, "purged exactly the old folder (got \(n))")
            check(!FileManager.default.fileExists(atPath: oldFolder.path), "old folder gone")
            check(FileManager.default.fileExists(atPath: root.appendingPathComponent("new-request-0001").path), "new folder kept")
        } catch { check(false, "purge threw \(error)") }

        print("\(checks) checks, \(failures) failures")
        exit(failures == 0 ? 0 : 1)
    }
}

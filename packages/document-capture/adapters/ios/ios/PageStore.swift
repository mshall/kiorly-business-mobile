import Foundation

/// App-private temporary storage for scanned pages. Foundation only.
///
/// Rules (SDK_CONTRACT section 7): files live under the app's temporary directory, never in the photo library or shared storage; one folder per request;
/// deleted on retake, cancel, failure, release, and when older than the age limit. File names are generated here and carry no document or person information.
final class PageStore {
    struct StoredPage {
        let handle: String
        let url: URL
        let byteSize: Int
    }

    enum StoreError: Error { case invalidRequestId, invalidHandle, writeFailed }

    let root: URL
    private let fm = FileManager.default

    init(root: URL = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true).appendingPathComponent(ScanPolicy.tempRootName, isDirectory: true)) {
        self.root = root
    }

    func requestFolder(_ requestId: String) throws -> URL {
        guard ScanPolicy.isValidRequestId(requestId) else { throw StoreError.invalidRequestId }
        return root.appendingPathComponent(requestId, isDirectory: true)
    }

    /// Writes one page. The data is written and released by the caller's autorelease pool; this type never keeps image bytes.
    func write(_ data: Data, requestId: String, format: ScanPolicy.PageFormat) throws -> StoredPage {
        let folder = try requestFolder(requestId)
        do {
            try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: nil)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            var mutableRoot = root
            try? mutableRoot.setResourceValues(values)
            let handle = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            let url = folder.appendingPathComponent(ScanPolicy.pageFileName(handle: handle, format: format), isDirectory: false)
            #if os(iOS)
            // Readable after the first unlock so a background upload can still read it, unreadable before.
            try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            #else
            try data.write(to: url, options: [.atomic])
            #endif
            return StoredPage(handle: handle, url: url, byteSize: data.count)
        } catch {
            throw StoreError.writeFailed
        }
    }

    /// Deletes one page (retake). Idempotent: a missing file is not an error.
    func deletePage(requestId: String, handle: String) throws {
        guard ScanPolicy.isValidHandle(handle) else { throw StoreError.invalidHandle }
        let folder = try requestFolder(requestId)
        for ext in ["jpg", "png"] {
            try? fm.removeItem(at: folder.appendingPathComponent("\(handle).\(ext)"))
        }
        removeIfEmpty(folder)
    }

    /// Deletes everything the request created. Idempotent.
    func deleteRequest(_ requestId: String) throws {
        let folder = try requestFolder(requestId)
        try? fm.removeItem(at: folder)
    }

    /// Deletes request folders older than `maxAgeMs`. Returns how many were removed. Only folders with a valid request id name are touched.
    @discardableResult
    func purgeStale(nowMs: Int64, maxAgeMs: Int64) -> Int {
        guard let names = try? fm.contentsOfDirectory(atPath: root.path) else { return 0 }
        let entries: [(name: String, modifiedAtMs: Int64)] = names.compactMap { name in
            let u = root.appendingPathComponent(name, isDirectory: true)
            guard let d = (try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate else { return nil }
            return (name, Int64(d.timeIntervalSince1970 * 1000))
        }
        let stale = ScanPolicy.staleRequestFolders(entries, nowMs: nowMs, maxAgeMs: maxAgeMs)
        for name in stale { try? fm.removeItem(at: root.appendingPathComponent(name, isDirectory: true)) }
        return stale.count
    }

    private func removeIfEmpty(_ folder: URL) {
        if let left = try? fm.contentsOfDirectory(atPath: folder.path), left.isEmpty { try? fm.removeItem(at: folder) }
    }
}

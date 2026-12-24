import Foundation

/// Pure rules of the iOS adapter. Foundation only, so they can be unit-checked on a Mac without a device or the Expo runtime
/// (see `Tests/run-logic-tests.sh`). Nothing here reads, decodes or touches image bytes.
enum ScanPolicy {
    /// Modes in which the platform scanner (automatic crop, perspective correction, filters) may run: paper-document modes only.
    /// Mirrors `MODE_POLICIES[*].nativeScannerAllowed` of the TypeScript contract; a TypeScript test fails when the two lists differ.
    /// Clinical originals, Aesthetics inputs, calibrated 3D, DICOM and generic imports are refused here as well as in TypeScript.
    static let nativeScannerModes: Set<String> = [
        "DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD",
    ]

    static func isNativeScannerAllowed(mode: String) -> Bool { nativeScannerModes.contains(mode) }

    /// Oldest iOS that has `VNDocumentCameraViewController` (Apple symbol page, PLATFORM_FACTS.md).
    static let minimumIOSMajor = 13

    static func isOSSupported(major: Int) -> Bool { major >= minimumIOSMajor }

    /// Folder name under the app-private temporary directory. One sub folder per request.
    static let tempRootName = "kiorly-document-capture"

    /// A request id becomes a folder name, so only a conservative alphabet and length are accepted (no path separators, no dots).
    static func isValidRequestId(_ s: String) -> Bool {
        let n = s.utf8.count
        guard n >= 8 && n <= 64 else { return false }
        return s.utf8.allSatisfy { ($0 >= 0x30 && $0 <= 0x39) || ($0 >= 0x41 && $0 <= 0x5A) || ($0 >= 0x61 && $0 <= 0x7A) || $0 == 0x2D || $0 == 0x5F }
    }

    /// Page handles are generated here (random hex), never taken from a person, a document or a caller.
    static func isValidHandle(_ s: String) -> Bool {
        s.utf8.count == 32 && s.utf8.allSatisfy { ($0 >= 0x30 && $0 <= 0x39) || ($0 >= 0x61 && $0 <= 0x66) }
    }

    enum PageFormat: String {
        case jpeg
        case png
        var fileExtension: String { self == .jpeg ? "jpg" : "png" }
        var mime: String { self == .jpeg ? "image/jpeg" : "image/png" }
    }

    /// Serialising the bitmap the scanner returns is unavoidable; this is the one place the quality is chosen. It is not an enhancement and no further
    /// resize, crop or filter happens afterwards. DC-06 (benchmark) may revise the constant; PNG is available for a lossless serialisation.
    static let jpegQuality: Double = 0.92

    static func pageFileName(handle: String, format: PageFormat) -> String { "\(handle).\(format.fileExtension)" }

    /// UIImage.Orientation raw values (up 0, down 1, left 2, right 3, upMirrored 4, downMirrored 5, leftMirrored 6, rightMirrored 7) to the EXIF
    /// orientation number (1 to 8) the JPEG or PNG file carries. Unknown values are reported as 1 (upright), never guessed otherwise.
    static func exifOrientation(uiImageOrientationRaw raw: Int) -> Int {
        switch raw {
        case 0: return 1
        case 4: return 2
        case 1: return 3
        case 5: return 4
        case 6: return 5
        case 3: return 6
        case 7: return 7
        case 2: return 8
        default: return 1
        }
    }

    /// Request folders older than `maxAgeMs` (left by a backgrounded or crashed app). Same age rule as `TEMP_FILE_MAX_AGE_MS` in the TypeScript contract.
    static func staleRequestFolders(_ entries: [(name: String, modifiedAtMs: Int64)], nowMs: Int64, maxAgeMs: Int64) -> [String] {
        entries.filter { isValidRequestId($0.name) && nowMs - $0.modifiedAtMs >= maxAgeMs }.map { $0.name }
    }
}

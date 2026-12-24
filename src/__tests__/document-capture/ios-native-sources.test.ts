import * as fs from "fs";
import * as path from "path";
import { MODE_POLICIES, CAPTURE_MODES, CAPTURE_ERROR_CODES, TEMP_FILE_MAX_AGE_MS } from "../../../packages/document-capture/src";
import { EXPO_MODULE_NAME } from "../../../packages/document-capture/adapters/ios/src";

/**
 * Source-level guards over the Swift files. They cannot prove the native code works (that needs a device, see DEVICE_TEST.md); they stop drift
 * between the Swift policy copy and the TypeScript contract, and stop forbidden capabilities (network, gallery, logging, third-party scanners) from
 * being added without a failing test.
 */
const ROOT = path.join(__dirname, "../../../packages/document-capture/adapters/ios");
const IOS = path.join(ROOT, "ios");
const read = (...p: string[]) => fs.readFileSync(path.join(...p), "utf8");
const swiftFiles = fs.readdirSync(IOS).filter((f) => f.endsWith(".swift"));
/** Code without comments, so a comment that names a forbidden API does not trip the scan. */
const code = (s: string) => s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

describe("Swift policy copy equals the TypeScript contract", () => {
  const policy = read(IOS, "ScanPolicy.swift");
  const swiftModes = [...policy.match(/nativeScannerModes: Set<String> = \[([^\]]*)\]/)![1].matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]).sort();
  it("native scanner modes are exactly the modes whose policy allows the native scanner", () => {
    const fromContract = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].nativeScannerAllowed).sort();
    expect(swiftModes).toEqual(fromContract);
  });
  it("no mode that forbids transformations is in the Swift list", () => {
    for (const m of swiftModes) expect(MODE_POLICIES[m as keyof typeof MODE_POLICIES].transformsAllowed).toBe(true);
  });
  it("the minimum iOS major is 13 (VNDocumentCameraViewController, PLATFORM_FACTS.md)", () => {
    expect(policy).toMatch(/minimumIOSMajor = 13/);
  });
  it("every error code the Swift core can return is a known contract code", () => {
    const core = read(IOS, "DocumentScannerCore.swift");
    const used = [...core.matchAll(/code: "([A-Z_]+)"/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(5);
    for (const c of used) expect(CAPTURE_ERROR_CODES as readonly string[]).toContain(c);
  });
});

describe("bridge parity", () => {
  const mod = read(IOS, "KiorlyDocumentScannerModule.swift");
  const ts = read(ROOT, "src", "native.ts");
  it("the Swift module name, config and TypeScript constant agree", () => {
    expect(mod).toContain(`Name("${EXPO_MODULE_NAME}")`);
    const cfg = JSON.parse(read(ROOT, "expo-module.config.json"));
    expect(cfg.platforms).toEqual(["apple"]); // iOS only: no Android or web code in this module
    expect(cfg.apple.modules).toEqual(["KiorlyDocumentScannerModule"]);
    expect(mod).toMatch(/class KiorlyDocumentScannerModule: Module/);
  });
  it("every native function of the TypeScript interface exists in Swift and vice versa", () => {
    const swiftFns = [...mod.matchAll(/AsyncFunction\("(\w+)"\)/g)].map((m) => m[1]).sort();
    const iface = ts.match(/interface KiorlyDocumentScannerNative \{([\s\S]*?)\n\}/)![1];
    const tsFns = [...iface.matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]).sort();
    expect(swiftFns).toEqual(tsFns);
  });
  it("the stale age the adapter uses equals the contract's temp-file age", () => {
    expect(TEMP_FILE_MAX_AGE_MS).toBe(15 * 60 * 1000);
  });
});

describe("what the native code must not do", () => {
  const all = swiftFiles.map((f) => [f, code(read(IOS, f))] as const);
  it.each(all)("%s: no network, gallery, logging, analytics or keychain-less secrets", (_f, src) => {
    expect(src).not.toMatch(/URLSession|URLRequest|CFNetwork|Network\.framework|import Network|WebKit|WKWebView/);
    expect(src).not.toMatch(/import Photos|PHPhotoLibrary|UIImageWriteToSavedPhotosAlbum|PHAsset/); // never the photo library
    expect(src).not.toMatch(/\bprint\(|NSLog\(|os_log|Logger\(|debugPrint\(|dump\(/); // no document content, names or paths in logs
    expect(src).not.toMatch(/UserDefaults|Analytics|Crashlytics|Firebase|Sentry/);
  });
  it("no third-party scanner or paid SDK: system frameworks only", () => {
    const imports = new Set(all.flatMap(([, s]) => [...s.matchAll(/^\s*import (\w+)/gm)].map((m) => m[1])));
    expect([...imports].sort()).toEqual(["AVFoundation", "ExpoModulesCore", "Foundation", "UIKit", "VisionKit"]);
    const pod = read(IOS, "KiorlyDocumentCaptureIOS.podspec");
    expect([...pod.matchAll(/s\.dependency '([^']+)'/g)].map((m) => m[1])).toEqual(["ExpoModulesCore"]);
  });
  it("the scanner result is never post-processed: no resize, crop, filter or metadata call after VisionKit returns the page", () => {
    const core = code(read(IOS, "DocumentScannerCore.swift"));
    expect(core).not.toMatch(/CIFilter|CIContext|CIImage|vImage|UIGraphicsImageRenderer|UIGraphicsBeginImageContext|cgImage\?\.cropping|CGImageDestination|CGImageSource|kCGImageProperty|\.resize|Vision\./);
    expect(core).toMatch(/jpegData\(compressionQuality: CGFloat\(ScanPolicy\.jpegQuality\)\)/); // the one serialisation, one constant
  });
  it("holds at most one decoded page at a time: pages are encoded in an autorelease pool and only plain values are collected", () => {
    const core = read(IOS, "DocumentScannerCore.swift");
    expect(core).toMatch(/autoreleasepool \{[\s\S]*scan\.imageOfPage\(at: i\)/);
    expect(core).not.toMatch(/\[UIImage\]|Array<UIImage>|var images|\.images\b/);
    expect(core).not.toMatch(/imageOfPage\(at: \d+\)/); // never a fixed index
  });
  it("temp files: app-private temporary directory, excluded from backup, file protection, no caller-chosen names", () => {
    const store = read(IOS, "PageStore.swift");
    expect(store).toMatch(/NSTemporaryDirectory\(\)/);
    expect(store).toMatch(/isExcludedFromBackup = true/);
    expect(store).toMatch(/completeFileProtectionUntilFirstUserAuthentication/);
    expect(store).not.toMatch(/documentDirectory|libraryDirectory|cachesDirectory|containerURL|applicationSupportDirectory/);
    expect(store).toMatch(/UUID\(\)/); // generated handle
  });
  it("the camera prompt comes from Info.plist (config plugin), the native code sets no permission text", () => {
    for (const [, src] of all) expect(src).not.toMatch(/NSCameraUsageDescription/);
  });
});

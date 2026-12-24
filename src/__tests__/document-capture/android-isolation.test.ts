import * as fs from "fs";
import * as path from "path";
import { AdapterRegistry, CaptureError, FLAVOR_VENDOR_RULES, type BuildFlavor } from "../../../packages/document-capture/src";
import { androidMlkitEntry, registerAndroidMlkit } from "../../../packages/document-capture/adapters/android/src/entry";
import { HARD_FLOOR_RAM_BYTES, MAX_PAGES, MIN_API_LEVEL, MIN_RAM_BYTES } from "../../../packages/document-capture/adapters/android/src/availability";

const ROOT = path.resolve(__dirname, "../../..");
const ADAPTER = path.join(ROOT, "packages/document-capture/adapters/android");
const ANDROID_SRC = path.join(ADAPTER, "android/src");
const SKIP_DIRS = new Set(["node_modules", ".git", "vendor", "dist", "build", ".expo", "ios", "coverage"]);

function walk(dir: string, accept: (f: string) => boolean, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, accept, out); } else if (accept(p)) out.push(p);
  }
  return out;
}
const read = (p: string) => fs.readFileSync(p, "utf8");
/** An import, require or dynamic import of the adapter source. A path inside a fixture string or a comment is not a reference. */
const IMPORTS_ADAPTER = /(?:from\s*|require\(\s*|import\(\s*|import\s+)["'][^"']*(?:document-capture\/adapters\/android|document-capture-android\/src|\.\.?\/adapters\/android|@kiorly\/document-capture-android)/;
const rel = (p: string) => path.relative(ROOT, p);

describe("build isolation: the Google adapter exists only in Google (play-gms) builds", () => {
  it("nothing outside the adapter folder, its plugin and its own tests references the adapter source", () => {
    const own = (f: string) => f.startsWith(ADAPTER + path.sep) || f.startsWith(path.join(ROOT, "plugins/document-capture-android") + path.sep) || path.basename(f).startsWith("android-");
    const offenders = walk(ROOT, (f) => /\.(ts|tsx|js|jsx|mjs|cjs|json)$/.test(f) && !own(f))
      .filter((f) => IMPORTS_ADAPTER.test(read(f)))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it("the import detector catches the usual ways of pulling the adapter in, and ignores fixture strings", () => {
    for (const bad of [
      'import { x } from "../../packages/document-capture/adapters/android/src";', 'const a = require("./packages/document-capture/adapters/android");',
      'await import("../adapters/android/src/entry")', 'import "@kiorly/document-capture-android";',
    ]) expect(IMPORTS_ADAPTER.test(bad)).toBe(true);
    expect(IMPORTS_ADAPTER.test('put("packages/document-capture/src/adapters/android.ts", `x`)')).toBe(false);
  });

  it("core and the other adapters never import the Google adapter", () => {
    const core = walk(path.join(ROOT, "packages/document-capture"), (f) => /\.(ts|tsx|js)$/.test(f) && !f.startsWith(ADAPTER + path.sep));
    expect(core.length).toBeGreaterThan(5);
    for (const f of core) expect(`${rel(f)}:${IMPORTS_ADAPTER.test(read(f))}`).toBe(`${rel(f)}:false`);
  });

  it("the Gradle file links Google code only inside the `if (gms)` block and only for the exact play-gms flavour", () => {
    const g = read(path.join(ADAPTER, "android/build.gradle"));
    expect(g).toMatch(/def gms = \(kiorlyFlavor == 'play-gms'\)/);
    expect(g).toMatch(/\?: 'none'/); // unset means no GMS
    const lines = g.split("\n");
    let depth = 0, inGms = false; const outside: string[] = [];
    for (const line of lines) {
      if (/^\s*if \(gms\) \{/.test(line)) { inGms = true; depth = 1; continue; }
      if (inGms) { depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length; if (depth <= 0) inGms = false; continue; }
      if (/com\.google|play-services|mlkit/.test(line) && !/^\s*\/\//.test(line)) outside.push(line.trim());
    }
    expect(outside).toEqual([]);
    expect(g).toMatch(/play-services-mlkit-document-scanner/); // and it IS linked in the gms block
    expect((g.match(/if \(gms\)/g) ?? []).length).toBeGreaterThanOrEqual(2); // dependencies + source set
    expect(g).toMatch(/gms \? \['src\/gms\/kotlin'\] : \['src\/stub\/kotlin'\]/);
  });

  it("only src/gms mentions Google classes; main, stub and test source sets are Google-free", () => {
    const googleRef = /com\.google\.(android\.gms|mlkit)|play-services|GoogleApiAvailability|GmsDocumentScann/;
    for (const set of ["main", "stub", "test"]) {
      for (const f of walk(path.join(ANDROID_SRC, set), () => true)) expect(`${rel(f)}:${googleRef.test(read(f))}`).toBe(`${rel(f)}:false`);
    }
    const gmsFiles = walk(path.join(ANDROID_SRC, "gms"), (f) => f.endsWith(".kt"));
    expect(gmsFiles.length).toBe(1);
    expect(googleRef.test(read(gmsFiles[0]))).toBe(true);
  });

  it("both backends define the same factory and the stub never touches Google", () => {
    const stub = read(path.join(ANDROID_SRC, "stub/kotlin/com/kiorly/documentcapture/android/StubScannerBackend.kt"));
    const gms = read(path.join(ANDROID_SRC, "gms/kotlin/com/kiorly/documentcapture/android/GmsScannerBackend.kt"));
    expect(stub).toContain("object ScannerBackendFactory");
    expect(gms).toContain("object ScannerBackendFactory");
    expect(stub).toContain("override val isGms: Boolean = false");
    expect(gms).toContain("override val isGms: Boolean = true");
  });

  it("the library manifest declares no Google metadata and no CAMERA permission of its own", () => {
    const m = read(path.join(ANDROID_SRC, "main/AndroidManifest.xml"));
    expect(m).not.toMatch(/com\.google|gms|android\.permission\.CAMERA|uses-permission/);
    expect(m).toContain('android:exported="false"'); // the FileProvider is private
  });

  it("the file provider only exposes the app-private cache sub-folder", () => {
    const x = read(path.join(ANDROID_SRC, "main/res/xml/kiorly_document_capture_paths.xml"));
    expect(x).toContain("<cache-path");
    expect(x).not.toMatch(/<(external[\w-]*|root-path|files-path)\b/);
  });

  it("Kotlin never logs: no Log., println, Timber or printStackTrace (no document content in logs)", () => {
    for (const f of walk(ANDROID_SRC, (p) => p.endsWith(".kt") && !p.includes("/test/"))) expect(`${rel(f)}:${/\bLog\.|println\(|Timber|printStackTrace/.test(read(f))}`).toBe(`${rel(f)}:false`);
  });

  it("registry: the manifest is google-only and flavour-restricted to play-gms", () => {
    const m = androidMlkitEntry().manifest;
    expect(m).toMatchObject({ id: "android-mlkit", platform: "android", vendor: "google", allowedFlavors: ["play-gms"] });
    for (const [flavor, vendors] of Object.entries(FLAVOR_VENDOR_RULES)) expect(vendors.includes("google")).toBe(flavor === "play-gms");
  });

  it.each(["huawei-appgallery", "app-store", "harmony", "web"] as BuildFlavor[])("a %s registry refuses the adapter at registration and never calls its loader", (flavor) => {
    const registry = new AdapterRegistry(flavor);
    const entry = androidMlkitEntry();
    const load = jest.spyOn(entry, "load");
    expect(() => registry.register(entry)).toThrow(CaptureError);
    expect(() => registerAndroidMlkit(registry)).toThrow(expect.objectContaining({ code: "ADAPTER_VENDOR_NOT_ALLOWED_IN_BUILD" }));
    expect(registry.registeredIds()).toEqual([]);
    expect(load).not.toHaveBeenCalled();
  });

  it("a play-gms registry accepts it, selects it for android and loads it lazily, once", async () => {
    const registry = new AdapterRegistry("play-gms");
    registerAndroidMlkit(registry, { nativeLoader: () => { throw new Error("not under test"); } });
    expect(registry.loadedIds()).toEqual([]); // registering loads nothing
    expect(registry.select("android")).toBe("android-mlkit");
    expect(registry.loadedIds()).toEqual([]); // selecting loads nothing
    const [a, b] = await Promise.all([registry.load("android-mlkit"), registry.load("android-mlkit")]);
    expect(a).toBe(b);
    expect(a.manifest.vendor).toBe("google");
    expect(registry.loadedIds()).toEqual(["android-mlkit"]);
  });
});

describe("importing never initialises the native module (lazy init)", () => {
  it("requireNativeModule runs on the first detect(), not at import or construction", async () => {
    jest.resetModules();
    const requireNativeModule = jest.fn(() => ({ probe: async () => { throw new Error("no device"); } }));
    jest.doMock("expo-modules-core", () => ({ requireNativeModule }));
    const mod = require("../../../packages/document-capture/adapters/android/src/index") as typeof import("../../../packages/document-capture/adapters/android/src/index");
    const adapter = mod.createAndroidMlkitAdapter();
    mod.androidMlkitEntry();
    expect(requireNativeModule).not.toHaveBeenCalled();
    await adapter.detect();
    expect(requireNativeModule).toHaveBeenCalledWith("KiorlyDocumentCaptureAndroid");
    jest.dontMock("expo-modules-core");
  });
});

describe("constants cannot drift between Kotlin and TypeScript", () => {
  const logic = read(path.join(ANDROID_SRC, "main/kotlin/com/kiorly/documentcapture/android/Logic.kt"));
  const num = (name: string) => Number((logic.match(new RegExp(`const val ${name} = ([0-9_]+)`)) as RegExpMatchArray)[1].replace(/_/g, ""));
  it("RAM, API and page limits match", () => {
    expect(num("MIN_RAM_BYTES")).toBe(MIN_RAM_BYTES);
    expect(num("HARD_FLOOR_RAM_BYTES")).toBe(HARD_FLOOR_RAM_BYTES);
    expect(num("MIN_API_LEVEL")).toBe(MIN_API_LEVEL);
    expect(num("MAX_PAGE_LIMIT")).toBe(MAX_PAGES);
  });
  it("the temp directory name and age match the contract and the TypeScript path check", () => {
    expect(logic).toContain('TEMP_ROOT = "kiorly-document-capture"');
    expect(logic).toContain("TEMP_MAX_AGE_MS = 15L * 60L * 1000L");
  });
  it("Logic.kt has no Android or Google import (pure JVM)", () => { expect(logic).not.toMatch(/^import /m); });
});

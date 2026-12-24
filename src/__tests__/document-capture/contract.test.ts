import * as fs from "fs";
import * as path from "path";
import {
  combineQuality, blocksSubmit, planTempCleanup, canMoveTemp, TEMP_FILE_MAX_AGE_MS, sanitiseTelemetry, sanitiseProcessingMetadata, byteSizeBucket,
  AdapterRegistry, CaptureError, CAPTURE_LOCALES, CAPTURE_STRING_KEYS, CAPTURE_STRINGS, isRtl,
  type AdapterEntry, type CaptureAdapter, type TempFileRef, type ProcessingMetadata,
} from "../../../packages/document-capture/src";

const entry = (id: AdapterEntry["manifest"]["id"], platform: AdapterEntry["manifest"]["platform"], vendor: AdapterEntry["manifest"]["vendor"], flavors: AdapterEntry["manifest"]["allowedFlavors"], load = jest.fn(async () => ({}) as CaptureAdapter)): AdapterEntry =>
  ({ manifest: { id, platform, vendor, allowedFlavors: flavors }, load });

describe("quality states", () => {
  it("worst measured state wins", () => {
    expect(combineQuality("p", [{ id: "BLUR", state: "ACCEPTABLE" }, { id: "GLARE", state: "WARNING" }]).state).toBe("WARNING");
    expect(combineQuality("p", [{ id: "BLUR", state: "UNACCEPTABLE" }, { id: "GLARE", state: "WARNING" }]).state).toBe("UNACCEPTABLE");
    expect(blocksSubmit(combineQuality("p", [{ id: "BLUR", state: "UNACCEPTABLE" }]))).toBe(true);
  });
  it("nothing measured is UNSUPPORTED, never ACCEPTABLE", () => {
    expect(combineQuality("p", []).state).toBe("UNSUPPORTED");
    expect(combineQuality("p", [{ id: "BLUR", state: "UNSUPPORTED" }]).state).toBe("UNSUPPORTED");
    expect(combineQuality("p", [{ id: "BLUR", state: "UNSUPPORTED" }, { id: "SKEW", state: "ACCEPTABLE" }]).state).toBe("ACCEPTABLE");
  });
});

describe("temp-file lifecycle", () => {
  const ref = (state: TempFileRef["state"], createdAtMs: number): TempFileRef => ({ handle: "h", uri: "u", createdAtMs, requestId: "r", state });
  it("plans deletion of discarded, uploaded and expired files only", () => {
    const now = 10 * TEMP_FILE_MAX_AGE_MS;
    const plan = planTempCleanup([ref("DISCARDED", now), ref("UPLOADED", now), ref("IN_USE", now), ref("IN_USE", now - TEMP_FILE_MAX_AGE_MS), ref("DELETED", 0)], now);
    expect(plan.map((r) => r.state)).toEqual(["DISCARDED", "UPLOADED", "IN_USE"]);
  });
  it("only moves forward", () => { expect(canMoveTemp("CREATED", "IN_USE")).toBe(true); expect(canMoveTemp("DELETED", "IN_USE")).toBe(false); expect(canMoveTemp("UPLOADED", "IN_USE")).toBe(false); });
});

describe("metadata and telemetry", () => {
  it("drops everything that is not allowlisted or looks like free text", () => {
    const out = sanitiseTelemetry({ event: "capture_done", mode: "ID_DOCUMENT", pageCount: 2, filename: "passport-ahmed.jpg", text: "name", gps: "30.0,31.2", errorCode: "has space", durationMs: Number.NaN });
    expect(out).toEqual({ event: "capture_done", mode: "ID_DOCUMENT", pageCount: 2 });
  });
  it("rebuilds upload metadata field by field", () => {
    const m = { sdkVersion: "0.1.0", adapterId: "web", mode: "DOCUMENT_SCAN", pageCount: 1, transforms: [{ op: "CROP", by: "NATIVE_SCANNER", extra: "x" }], originalRetained: false, byteSizeBefore: 10, byteSizeAfter: 5, compressionProfile: "NONE", durationMs: 3, onDevice: true, gps: "1,2", exif: { Make: "x" }, contentSha256: "zz" } as unknown as ProcessingMetadata;
    const out = sanitiseProcessingMetadata(m) as unknown as Record<string, unknown>;
    expect(out.gps).toBeUndefined(); expect(out.exif).toBeUndefined(); expect(out.contentSha256).toBeUndefined();
    expect((out.transforms as Record<string, unknown>[])[0]).toEqual({ op: "CROP", by: "NATIVE_SCANNER" });
  });
  it("buckets sizes", () => { expect(byteSizeBucket(10)).toBe("lt256k"); expect(byteSizeBucket(6 * 1024 * 1024)).toBe("ge5m"); });
});

describe("adapter registry (independence)", () => {
  it("registering never loads; the first load does, once", async () => {
    const load = jest.fn(async () => ({}) as CaptureAdapter);
    const r = new AdapterRegistry("play-gms");
    r.register(entry("android-mlkit", "android", "google", ["play-gms"], load));
    expect(load).not.toHaveBeenCalled();
    expect(r.loadedIds()).toEqual([]);
    const id = r.select("android");
    await Promise.all([r.load(id), r.load(id)]);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("a Huawei build refuses the Google adapter and a Google build refuses the Huawei adapter", () => {
    expect(() => new AdapterRegistry("huawei-appgallery").register(entry("android-mlkit", "android", "google", ["play-gms"]))).toThrow(CaptureError);
    expect(() => new AdapterRegistry("play-gms").register(entry("huawei-hms", "huawei", "huawei", ["huawei-appgallery"]))).toThrow(CaptureError);
    expect(() => new AdapterRegistry("huawei-appgallery").register(entry("huawei-hms", "huawei", "huawei", ["huawei-appgallery"]))).not.toThrow();
    expect(() => new AdapterRegistry("app-store").register(entry("ios-visionkit", "ios", "apple", ["app-store"]))).not.toThrow();
  });
  it("unknown platform is a structured error", () => { expect(() => new AdapterRegistry("web").select("ios")).toThrow(CaptureError); });
});

describe("i18n", () => {
  it("every key exists in ar, en, fr and es and is not empty", () => {
    for (const l of CAPTURE_LOCALES) for (const k of CAPTURE_STRING_KEYS) expect((CAPTURE_STRINGS[l][k] ?? "").trim().length).toBeGreaterThan(0);
  });
  it("only Arabic is right to left", () => { expect(CAPTURE_LOCALES.filter(isRtl)).toEqual(["ar"]); });
});

describe("package independence (source scan)", () => {
  const dir = path.join(__dirname, "../../../packages/document-capture/src");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts"));
  const FORBIDDEN = [/from\s+["'](react|react-native|expo)/, /@google-mlkit|@react-native-ml-kit|react-native-mlkit|play-services/i, /@huawei|hms-core|@hmscore/i, /@aws-sdk|aws-sdk/, /kiorly-marketplace|@kiorly\/marketplace/, /from\s+["']fs["']/, /console\.(log|info|debug)/];
  it.each(files)("%s has no native, vendor, cloud or marketplace import and does not log", (f) => {
    const src = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("*") && !l.trim().startsWith("//") && !l.trim().startsWith("/**")).join("\n");
    for (const re of FORBIDDEN) expect(src).not.toMatch(re);
  });
  it("package.json has no runtime dependencies", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "../package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
  });
});

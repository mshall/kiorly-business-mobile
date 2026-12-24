/**
 * Architecture fitness (W359 / DC-11): no NEW document camera, scanner, picker or canvas image encoder outside @kiorly/document-capture.
 * The engine is the canonical Clinic file `scripts/ci/document-capture-fitness.mjs`, vendored here byte for byte (pinned by SHA-256 below,
 * so drift is a red test, not a silent fork). This test runs it on the real tree and proves it catches a new implementation.
 * Adoption and update procedure: Clinic `_docs/document-capture/FITNESS_RULE.md`. Runs inside the existing `npm test` (no new check name).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(__dirname, "..", "..", "..");
const script = join(root, "scripts", "document-capture-fitness.mjs");
const ENGINE_SHA256 = "c443becfe6945a8c6856a31e36d4facc88fe32a838a1a5a03cdf0b5a0989ac7b";

const run = (args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

describe("document capture fitness rule", () => {
  it("vendored engine is identical to the canonical Clinic copy (pinned SHA-256)", () => {
    expect(createHash("sha256").update(readFileSync(script)).digest("hex")).toBe(ENGINE_SHA256);
  });

  it("the real tree has no unauthorised capture implementation, stale or expired allowlist entry", () => {
    const r = run(["--repo", root]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("document-capture-fitness: ok");
  });

  it("allowlist rows carry an owner and an expiry date or an exemption reference, with exact files", () => {
    const a = JSON.parse(readFileSync(join(root, "scripts", "document-capture-allowlist.json"), "utf8")) as { entries: Array<Record<string, unknown>> };
    expect(a.entries.length).toBeGreaterThan(0);
    for (const e of a.entries) {
      expect(typeof e.owner).toBe("string");
      expect(e.expiryRef).toBeTruthy();
      expect(String(e.file)).not.toMatch(/[*?{}[\]]/);
      if (e.class === "MIGRATE_TO_SDK") expect(String(e.expiry)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  describe("mutation proofs on a scratch tree (the real allowlist and config)", () => {
    let dir = "";
    const put = (rel: string, text: string) => { mkdirSync(join(dir, rel, ".."), { recursive: true }); writeFileSync(join(dir, rel), text); };
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "dcfit-bm-"));
      for (const r of ["app", "src", "packages", "plugins"]) mkdirSync(join(dir, r), { recursive: true });
      writeFileSync(join(dir, "allow.json"), JSON.stringify({ version: 1, entries: [] }));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));
    const go = () => run(["--repo", dir, "--config", join(root, "scripts", "document-capture-fitness.config.json"), "--allowlist", join(dir, "allow.json"), "--today", "2026-12-26"]);

    it("fails on a new expo-camera document screen", () => {
      put("app/new-scan.tsx", `import { CameraView } from "expo-camera";\nconst p = await cam.current.takePictureAsync({ quality: 1 });`);
      const r = go();
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("NEW unauthorised document capture implementation: app/new-scan.tsx");
    });
    it("fails on a new image picker and on a new vision-camera screen", () => {
      put("src/a.tsx", `import * as ImagePicker from "expo-image-picker";`);
      put("src/b.tsx", `import { Camera } from "react-native-vision-camera";`);
      const r = go();
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("src/a.tsx");
      expect(r.stderr).toContain("src/b.tsx");
    });
    it("allows a QR or barcode scanner screen without an allowlist row", () => {
      put("src/scan.tsx", `import { CameraView } from "expo-camera";\n<CameraView barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={f} />`);
      expect(go().status).toBe(0);
    });
    it("allows the SDK package itself to hold adapters", () => {
      put("packages/document-capture/src/adapters/android.ts", `import { CameraView } from "expo-camera";\ncam.takePictureAsync({});`);
      expect(go().status).toBe(0);
    });
    it("fails when a clinical photography file starts using a transformation helper or canvas encode", () => {
      writeFileSync(join(dir, "allow.json"), JSON.stringify({ version: 1, entries: [{ id: "T", file: "src/photo.tsx", signals: { RN_CAMERA_IMPORT: 1, RN_TAKE_PICTURE: 1 }, class: "CLINICAL_PHOTOGRAPHY", owner: "DC-09", expiry: null, expiryRef: "exempt: test" }] }));
      put("src/photo.tsx", `import { CameraView } from "expo-camera";\nimport { enhanceImage } from "@/lib/enhance-image";\ncam.takePictureAsync({});`);
      const r = go();
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("CLINICAL INTEGRITY");
    });
  });
});

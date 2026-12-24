import * as fs from "fs";
import * as path from "path";
import { createPrintQueue, type RenderedDocument } from "../../../packages/printing/src";
import { createWebPrinter, type WebPrintEnv } from "../../../packages/printing/src/web";
import { createNodePdfPorts, nodeDeflate } from "../../../packages/printing/src/node";
import { fullPorts, syntheticFont } from "./helpers";

const SRC = path.join(__dirname, "../../../packages/printing/src");
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe("web printer adapter", () => {
  const pdf: RenderedDocument = { kind: "pdf", bytes: new Uint8Array([37, 80, 68, 70]), paper: "thermal-80", pages: 1 };
  const makeEnv = (win: ReturnType<WebPrintEnv["open"]>) => {
    const log: string[] = [];
    const env: WebPrintEnv = {
      createBlob: (b, m) => { log.push(`blob:${m}:${b.length}`); return { b }; },
      createObjectURL: () => { log.push("url"); return "blob:x"; },
      revokeObjectURL: () => log.push("revoke"),
      open: (u, t, f) => { log.push(`open:${u}:${t}:${f}`); return win; },
      setTimeout: (fn) => { log.push("timer"); fn(); return 0; },
    };
    return { env, log };
  };
  it("opens the PDF in a window and prints on load", async () => {
    let onLoad: () => void = () => undefined;
    const print = jest.fn();
    const { env, log } = makeEnv({ addEventListener: (_t, cb) => { onLoad = cb; }, print });
    await createWebPrinter(env).print({ jobId: "pj_1", document: pdf, copies: 1, attempt: 1, reprint: false });
    expect(log).toContain("blob:application/pdf:4");
    expect(log.some((l) => l.startsWith("open:blob:x:_blank:noopener"))).toBe(true);
    expect(log).toContain("revoke");
    onLoad();
    expect(print).toHaveBeenCalledTimes(1);
  });
  it("a blocked pop-up is REJECTED and not retryable; text documents are unsupported", async () => {
    const { env } = makeEnv(null);
    await expect(createWebPrinter(env).print({ jobId: "j", document: pdf, copies: 1, attempt: 1, reprint: false })).rejects.toMatchObject({ code: "REJECTED", retryable: false });
    await expect(createWebPrinter(env).print({ jobId: "j", document: { kind: "text", lines: ["x"], columns: 32, direction: "ltr", paper: "thermal-58" }, copies: 1, attempt: 1, reprint: false })).rejects.toMatchObject({ code: "UNSUPPORTED_DOCUMENT" });
  });
  it("works as the queue's printer port end to end", async () => {
    const { env } = makeEnv({ addEventListener: () => undefined, print: () => undefined });
    const queue = createPrintQueue({ printer: createWebPrinter(env), pdfPorts: fullPorts() });
    const { job } = await queue.submit({
      templateId: "thermal.queue-ticket", locale: "ar", paper: "thermal-80", idempotencyKey: "web-1", documentRef: "T-1",
      data: { clinicNameEn: "Noor", clinicNameAr: "النور", ticketNumber: 3 },
    });
    expect((await queue.run(job.id)).state).toBe("DONE");
  });
});

describe("node ports", () => {
  it("deflate round-trips and the port bundle carries font and QR", () => {
    const zlib = require("zlib");
    const data = Buffer.alloc(2000, 7);
    expect(Buffer.from(zlib.inflateSync(nodeDeflate(data))).equals(data)).toBe(true);
    const tmp = path.join(require("os").tmpdir(), `kp-font-${process.pid}.ttf`);
    fs.writeFileSync(tmp, syntheticFont);
    try {
      const ports = createNodePdfPorts({ arabicFontPath: tmp });
      expect(ports.arabicFont!.length).toBe(syntheticFont.length);
      expect(typeof ports.deflate).toBe("function");
    } finally { fs.rmSync(tmp, { force: true }); }
    expect(createNodePdfPorts().arabicFont).toBeNull();
  });
});

describe("independence (KUXF: selective import, no Marketplace, no hidden runtime dependency)", () => {
  const src = files(SRC).filter((f) => f.endsWith(".ts"));
  const imports = (f: string) => [...fs.readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
  it("the core, web and testing entries import only relative modules", () => {
    for (const f of src.filter((x) => !x.includes(`${path.sep}node${path.sep}`))) {
      for (const spec of imports(f)) expect({ file: path.relative(SRC, f), spec: spec.startsWith(".") ? "relative" : spec }).toEqual({ file: path.relative(SRC, f), spec: "relative" });
    }
  });
  it("only the node entry touches Node built-ins, and only fs and zlib", () => {
    const node = src.filter((x) => x.includes(`${path.sep}node${path.sep}`)).flatMap(imports).filter((s) => !s.startsWith("."));
    expect(node.sort()).toEqual(["node:fs", "node:zlib"]);
  });
  it("package.json declares no dependencies of any kind", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(SRC, "../package.json"), "utf8"));
    for (const k of ["dependencies", "peerDependencies", "optionalDependencies"]) expect(pkg[k]).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/printing");
    expect(pkg.version).toBe("0.1.0");
  });
  it("never reads the clock for document content, randomness, or a font file path", () => {
    const joined = src.filter((f) => !f.includes(`${path.sep}testing${path.sep}`)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
    expect(joined).not.toMatch(/Math\.random|crypto\.getRandomValues|toLocaleString|toLocaleDateString|process\.cwd|__dirname|require\(/);
    expect(joined).not.toMatch(/marketplace|kiorex|document-capture/i);
  });
  it("the kill switch key is the contracts catalogue key", () => {
    expect(fs.readFileSync(path.join(SRC, "job/types.ts"), "utf8")).toContain('"kuxf.printing"');
  });
});

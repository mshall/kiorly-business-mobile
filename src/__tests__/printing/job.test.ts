import {
  KUXF_PRINTING_FLAG, PrintError, createMemoryStore, createPrintQueue, safeFields, createTemplateRegistry, deriveJobId, suggestIdempotencyKey, queueTicketTemplate, paymentReceiptTemplate, sha256Hex,
  type FlagPort, type PrintTemplate, type PaymentReceiptData,
} from "../../../packages/printing/src";
import { createCountingTransaction, createFakePrinter, createMemoryLogger } from "../../../packages/printing/src/testing";
import { fullPorts, latin1 } from "./helpers";

const SENTINEL = "Zorblax Quuxington";
const receipt = (over: Partial<PaymentReceiptData> = {}): PaymentReceiptData => ({
  clinicNameEn: "Noor Clinic", clinicNameAr: "عيادة النور", receiptNumber: "R-1", patientName: SENTINEL,
  lines: [{ label: "Consultation", amount: "350.00" }], total: "350.00", currency: "EGP", ...over,
});
const base = { templateId: "thermal.payment-receipt", locale: "en", paper: "thermal-80" as const, issuedAt: "2026-12-25T10:30:00Z" };
let now = 1_000;
const clock = () => (now += 10);

function setup(script?: Parameters<typeof createFakePrinter>[0], extra: Partial<Parameters<typeof createPrintQueue>[0]> = {}) {
  const printer = createFakePrinter(script);
  const logger = createMemoryLogger();
  const queue = createPrintQueue({ printer, pdfPorts: fullPorts(), logger, clock, ...extra });
  return { printer, logger, queue };
}

describe("job id and idempotent submit", () => {
  it("the id is a pure function of the key (stable across calls and platforms)", () => {
    expect(deriveJobId("print:R-1:a")).toBe(deriveJobId("print:R-1:a"));
    expect(deriveJobId("print:R-1:a")).not.toBe(deriveJobId("print:R-1:b"));
    expect(deriveJobId("k")).toBe(`pj_${sha256Hex("kiorly-printing/v1|k").slice(0, 32)}`);
    expect(deriveJobId("k")).toMatch(/^pj_[0-9a-f]{32}$/);
  });
  it("sha256 matches the standard vectors", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("a".repeat(1000))).toBe("41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3");
  });
  it("submitting the same key twice creates one job and prints once", async () => {
    const { queue, printer } = setup();
    const spec = { ...base, idempotencyKey: "print:R-1", documentRef: "R-1", data: receipt() };
    const a = await queue.submit(spec);
    const b = await queue.submit(spec);
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.job.id).toBe(a.job.id);
    await queue.run(a.job.id);
    await queue.run(a.job.id); // a second run of a DONE job must not print again
    expect(printer.calls).toHaveLength(1);
    expect((await queue.list())).toHaveLength(1);
  });
  it("suggestIdempotencyKey separates copies of the same document", () => {
    const k = (copy: number) => suggestIdempotencyKey({ documentRef: "R-1", templateId: "t.x", paper: "thermal-80", locale: "ar", copy });
    expect(k(1)).not.toBe(k(2));
    expect(k(1)).toBe(k(1));
  });
  it("rejects unusable input before anything is stored", async () => {
    const { queue } = setup();
    await expect(queue.submit({ ...base, idempotencyKey: "has space", documentRef: "R-1", data: receipt() })).rejects.toMatchObject({ code: "INVALID_DATA" });
    await expect(queue.submit({ ...base, idempotencyKey: "k1", documentRef: "Ahmed Ali", data: receipt() })).rejects.toMatchObject({ code: "INVALID_DATA" });
    await expect(queue.submit({ ...base, idempotencyKey: "k2", documentRef: "R-1", data: { nonsense: 1 } })).rejects.toMatchObject({ code: "INVALID_DATA" });
    await expect(queue.submit({ ...base, templateId: "nope.x", idempotencyKey: "k3", documentRef: "R-1", data: receipt() })).rejects.toMatchObject({ code: "UNKNOWN_TEMPLATE" });
    await expect(queue.submit({ ...base, paper: "a4" as never, idempotencyKey: "k4", documentRef: "R-1", data: receipt() })).rejects.toMatchObject({ code: "UNSUPPORTED_PAPER" });
    await expect(queue.submit({ ...base, idempotencyKey: "k5", documentRef: "R-1", data: receipt(), copies: 0 })).rejects.toMatchObject({ code: "INVALID_DATA" });
    expect(await queue.list()).toHaveLength(0);
  });
});

describe("a retry re-renders and NEVER re-posts the business transaction", () => {
  it("replaying a failed print does not call the transaction port again", async () => {
    const { queue, printer } = setup(["PRINTER_OFFLINE", "PRINTER_OFFLINE", "ok"]);
    const tx = createCountingTransaction("R-9", receipt());
    const input = { idempotencyKey: "print:R-9", transaction: tx, print: base };

    const first = await queue.commitAndPrint(input);
    expect(first.transaction).toBe("COMMITTED_NOW");
    expect(first.print).toBe("FAILED");
    expect(first.errorCode).toBe("PRINTER_OFFLINE");
    expect(tx.calls).toHaveLength(1);

    const jobId = first.job!.id;
    const second = await queue.retry(jobId);
    expect(second.state).toBe("FAILED");
    expect(tx.calls).toHaveLength(1);

    const third = await queue.retry(jobId);
    expect(third.state).toBe("DONE");
    expect(tx.calls).toHaveLength(1); // three print attempts, one transaction
    expect(printer.calls).toHaveLength(3);
    expect(printer.paper).toHaveLength(1);
  });

  it("calling commitAndPrint again with the same key (app restart, double tap) does not re-commit", async () => {
    const { queue, printer } = setup(["PAPER_OUT", "ok"]);
    const tx = createCountingTransaction("R-10", receipt());
    const input = { idempotencyKey: "print:R-10", transaction: tx, print: base };
    const a = await queue.commitAndPrint(input);
    expect(a.print).toBe("FAILED");
    const b = await queue.commitAndPrint(input);
    expect(b.transaction).toBe("ALREADY_COMMITTED");
    expect(b.committed).toBeUndefined();
    expect(b.print).toBe("DONE");
    expect(tx.calls).toHaveLength(1);
    const c = await queue.commitAndPrint(input); // already printed: nothing more happens
    expect(c.print).toBe("DONE");
    expect(tx.calls).toHaveLength(1);
    expect(printer.paper).toHaveLength(1);
  });

  it("concurrent commitAndPrint calls for one key commit once", async () => {
    const { queue } = setup();
    const tx = createCountingTransaction("R-11", receipt());
    const input = { idempotencyKey: "print:R-11", transaction: tx, print: base };
    const results = await Promise.all([queue.commitAndPrint(input), queue.commitAndPrint(input), queue.commitAndPrint(input)]);
    expect(tx.calls).toHaveLength(1);
    expect(results.filter((r) => r.transaction === "COMMITTED_NOW")).toHaveLength(1);
    expect(new Set(results.map((r) => r.job!.id)).size).toBe(1);
  });

  it("every attempt RENDERS again from the stored snapshot (a spy template proves it)", async () => {
    let renders = 0;
    const spy: PrintTemplate<{ n: number }> = {
      id: "test.spy", version: 1, papers: ["thermal-80"],
      validate: (d) => d as { n: number },
      render: (d, ctx) => { renders++; return { kind: "text", lines: [`n=${d.n}`, `attempt=${ctx.attempt}`], columns: 48, direction: "ltr", paper: ctx.paper }; },
    };
    const { queue, printer } = setup(["PRINTER_OFFLINE", "PRINTER_OFFLINE", "ok"], { templates: createTemplateRegistry([spy]) });
    const { job } = await queue.submit({ ...base, templateId: "test.spy", idempotencyKey: "spy-1", documentRef: "S-1", data: { n: 7 } });
    await queue.run(job.id);
    await queue.retry(job.id);
    await queue.retry(job.id);
    expect(renders).toBe(3);
    expect(printer.calls.map((c) => (c.document as { lines: string[] }).lines[1])).toEqual(["attempt=1", "attempt=2", "attempt=3"]);
    expect(printer.calls.every((c) => c.jobId === job.id)).toBe(true); // the device sees one stable client request id
  });

  it("the retried document is byte-identical to the first (same issue time, no clock read)", async () => {
    const { queue, printer } = setup(["PRINTER_OFFLINE", "ok"]);
    const { job } = await queue.submit({ ...base, idempotencyKey: "same-bytes", documentRef: "R-2", data: receipt() });
    await queue.run(job.id);
    now += 3_600_000; // an hour later
    await queue.retry(job.id);
    const [a, b] = printer.calls.map((c) => c.document);
    expect(a!.kind === "pdf" && b!.kind === "pdf" && latin1(a!.bytes) === latin1(b!.bytes)).toBe(true);
  });

  it("a failed transaction leaves no job, and the error is passed on unchanged", async () => {
    const { queue, printer } = setup();
    const boom = new Error("card declined");
    const tx = { commit: jest.fn().mockRejectedValue(boom) };
    await expect(queue.commitAndPrint({ idempotencyKey: "print:R-12", transaction: tx, print: base })).rejects.toBe(boom);
    expect(await queue.list()).toHaveLength(0);
    expect(printer.calls).toHaveLength(0);
  });

  it("a bad key, template, paper or copy count is refused BEFORE the transaction runs", async () => {
    const { queue } = setup();
    const tx = createCountingTransaction("R-14", receipt());
    await expect(queue.commitAndPrint({ idempotencyKey: "bad key", transaction: tx, print: base })).rejects.toMatchObject({ code: "INVALID_DATA" });
    await expect(queue.commitAndPrint({ idempotencyKey: "pf-1", transaction: tx, print: { ...base, templateId: "no.such" } })).rejects.toMatchObject({ code: "UNKNOWN_TEMPLATE" });
    await expect(queue.commitAndPrint({ idempotencyKey: "pf-2", transaction: tx, print: { ...base, paper: "a4" as never } })).rejects.toMatchObject({ code: "UNSUPPORTED_PAPER" });
    await expect(queue.commitAndPrint({ idempotencyKey: "pf-3", transaction: tx, print: { ...base, copies: 9 } })).rejects.toMatchObject({ code: "INVALID_DATA" });
    expect(tx.calls).toHaveLength(0);
  });

  it("a transaction that returns an unusable document ref still consumes the key", async () => {
    const { queue } = setup();
    const tx = createCountingTransaction("Ahmed Ali, 12 Nile St", receipt());
    const input = { idempotencyKey: "print:R-17", transaction: tx, print: base };
    expect(await queue.commitAndPrint(input)).toMatchObject({ transaction: "COMMITTED_NOW", print: "NOT_QUEUED", errorCode: "INVALID_DATA" });
    expect((await queue.commitAndPrint(input)).transaction).toBe("ALREADY_COMMITTED");
    expect(tx.calls).toHaveLength(1);
    expect(JSON.stringify(await queue.list())).not.toContain("Ahmed");
  });

  it("unusable template data after a committed transaction consumes the key and never re-commits", async () => {
    const { queue } = setup();
    const tx = createCountingTransaction("R-13", { garbage: true });
    const input = { idempotencyKey: "print:R-13", transaction: tx, print: base };
    const a = await queue.commitAndPrint(input);
    expect(a).toMatchObject({ transaction: "COMMITTED_NOW", print: "NOT_QUEUED", errorCode: "INVALID_DATA" });
    const b = await queue.commitAndPrint(input);
    expect(b.transaction).toBe("ALREADY_COMMITTED");
    expect(tx.calls).toHaveLength(1);
  });
});

describe("retry rules", () => {
  it("lost acknowledgement: the retry is marked as a possible duplicate copy", async () => {
    const { queue, printer } = setup(["lost-ack", "ok"]);
    const { job } = await queue.submit({ ...base, idempotencyKey: "dup-1", documentRef: "R-3", data: receipt() });
    const failed = await queue.run(job.id);
    expect(failed.lastError).toEqual({ code: "TIMEOUT", retryable: true });
    expect(failed.possibleDuplicate).toBe(true);
    await queue.retry(job.id);
    expect(printer.calls.map((c) => c.reprint)).toEqual([false, true]);
    const [, second] = printer.calls;
    expect(second!.document.kind === "pdf" && latin1(second!.document.bytes)).toContain("/F1"); // sanity: a real PDF
  });
  it("a clean refusal (paper out) is NOT marked duplicate", async () => {
    const { queue, printer } = setup(["PAPER_OUT", "ok"]);
    const { job } = await queue.submit({ ...base, idempotencyKey: "dup-2", documentRef: "R-4", data: receipt() });
    await queue.run(job.id);
    await queue.retry(job.id);
    expect(printer.calls.map((c) => c.reprint)).toEqual([false, false]);
  });
  it("non-retryable failures cannot be retried; attempts are capped", async () => {
    const a = setup(["REJECTED"]);
    const j1 = (await a.queue.submit({ ...base, idempotencyKey: "nr-1", documentRef: "R-5", data: receipt() })).job;
    expect((await a.queue.run(j1.id)).lastError).toEqual({ code: "REJECTED", retryable: false });
    await expect(a.queue.retry(j1.id)).rejects.toMatchObject({ code: "INVALID_STATE" });

    const b = setup(["PRINTER_OFFLINE"], { maxAttempts: 2 });
    const j2 = (await b.queue.submit({ ...base, idempotencyKey: "nr-2", documentRef: "R-6", data: receipt() })).job;
    await b.queue.run(j2.id);
    const last = await b.queue.retry(j2.id);
    expect(last.attempts).toBe(2);
    expect(last.lastError!.retryable).toBe(false);
    await expect(b.queue.retry(j2.id)).rejects.toMatchObject({ code: "MAX_ATTEMPTS" });
  });
  it("an unknown thrown error becomes UNKNOWN (retryable, ambiguous) and its message is dropped", async () => {
    const printer = { print: jest.fn().mockRejectedValue(new Error(`socket 10.0.0.7 closed while printing ${SENTINEL}`)) };
    const { queue, logger } = setup(undefined, { printer });
    const { job } = await queue.submit({ ...base, idempotencyKey: "unk-1", documentRef: "R-7", data: receipt() });
    const m = await queue.run(job.id);
    expect(m.lastError).toEqual({ code: "UNKNOWN", retryable: true });
    expect(m.possibleDuplicate).toBe(true);
    expect(JSON.stringify([m, logger.events])).not.toContain("10.0.0.7");
  });
  it("a render failure is final and does not reach the printer", async () => {
    const bad: PrintTemplate<unknown> = { id: "test.bad", version: 1, papers: ["thermal-80"], validate: (d) => d, render: () => { throw new Error("boom with secrets"); } };
    const { queue, printer } = setup(undefined, { templates: createTemplateRegistry([bad]) });
    const { job } = await queue.submit({ ...base, templateId: "test.bad", idempotencyKey: "rf-1", documentRef: "R-8", data: {} });
    const m = await queue.run(job.id);
    expect(m.lastError).toEqual({ code: "RENDER_FAILED", retryable: false });
    expect(printer.calls).toHaveLength(0);
  });
  it("cancel works before printing and not after", async () => {
    const { queue, printer } = setup();
    const a = (await queue.submit({ ...base, idempotencyKey: "c-1", documentRef: "R-14", data: receipt() })).job;
    expect((await queue.cancel(a.id)).state).toBe("CANCELLED");
    expect((await queue.run(a.id)).state).toBe("CANCELLED");
    expect(printer.calls).toHaveLength(0);
    const b = (await queue.submit({ ...base, idempotencyKey: "c-2", documentRef: "R-15", data: receipt() })).job;
    await queue.run(b.id);
    await expect(queue.cancel(b.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("a crash mid-print is recovered as FAILED and flagged as a possible duplicate", async () => {
    let release!: () => void;
    const hang = new Promise<void>((r) => (release = r));
    const slow = { print: jest.fn(() => hang) };
    const q2 = createPrintQueue({ printer: slow, pdfPorts: fullPorts(), clock });
    const { job } = await q2.submit({ ...base, idempotencyKey: "crash-1", documentRef: "R-16", data: receipt() });
    const running = q2.run(job.id);
    await new Promise((r) => setTimeout(r, 20));
    expect((await q2.get(job.id))!.state).toBe("PRINTING");
    const recovered = await q2.recoverInterrupted(); // what the app does on next start (here the same process, store shared)
    expect(recovered[0]).toMatchObject({ state: "FAILED", possibleDuplicate: true, lastError: { code: "UNKNOWN", retryable: true } });
    release(); await running.catch(() => undefined);
    expect(slow.print).toHaveBeenCalledTimes(1);
  });
});

describe("kill switch kuxf.printing", () => {
  const flags = (on: boolean): FlagPort & { asked: string[] } => { const asked: string[] = []; return { asked, isEnabled: (k) => { asked.push(k); return on; } }; };
  it("OFF blocks new jobs but never the business transaction", async () => {
    const f = flags(false);
    const { queue, printer } = setup(undefined, { flags: f });
    await expect(queue.submit({ ...base, idempotencyKey: "f-1", documentRef: "R-20", data: receipt() })).rejects.toMatchObject({ code: "FEATURE_DISABLED" });
    const tx = createCountingTransaction("R-21", receipt());
    const input = { idempotencyKey: "print:R-21", transaction: tx, print: base };
    const r = await queue.commitAndPrint(input);
    expect(r).toMatchObject({ transaction: "COMMITTED_NOW", print: "DISABLED", errorCode: "FEATURE_DISABLED" });
    expect(r.job!.state).toBe("SKIPPED");
    const again = await queue.commitAndPrint(input);
    expect(again.transaction).toBe("ALREADY_COMMITTED");
    expect(tx.calls).toHaveLength(1);
    expect(printer.calls).toHaveLength(0);
    expect(f.asked.every((k) => k === KUXF_PRINTING_FLAG && k === "kuxf.printing")).toBe(true);
  });
  it("ON prints; a flag client that throws never blocks a receipt", async () => {
    const throwing: FlagPort = { isEnabled: () => { throw new Error("flag service down"); } };
    const { queue, printer } = setup(undefined, { flags: throwing });
    const r = await queue.commitAndPrint({ idempotencyKey: "print:R-22", transaction: createCountingTransaction("R-22", receipt()), print: base });
    expect(r.print).toBe("DONE");
    expect(printer.paper).toHaveLength(1);
  });
});

describe("no PHI in queue metadata, logs or retained state", () => {
  it("the patient name appears on the printed document only", async () => {
    const { queue, printer, logger } = setup(["PRINTER_OFFLINE", "ok"]);
    const r = await queue.commitAndPrint({ idempotencyKey: "print:R-30", transaction: createCountingTransaction("R-30", receipt()), print: base });
    await queue.retry(r.job!.id);
    const meta = await queue.get(r.job!.id);
    expect(JSON.stringify(meta)).not.toContain(SENTINEL);
    expect(JSON.stringify(await queue.list())).not.toContain(SENTINEL);
    expect(JSON.stringify(logger.events)).not.toContain(SENTINEL);
    expect(JSON.stringify(logger.events)).not.toContain("Noor");
    // the document itself does carry it (that is its job)
    expect(printer.paper).toHaveLength(1);
    expect(latin1(printer.paper[0]!.document.kind === "pdf" ? printer.paper[0]!.document.bytes : new Uint8Array())).toContain("Zorblax");
  });
  it("the snapshot is dropped when the job is DONE", async () => {
    const stored: unknown[] = [];
    const store = createMemoryStore();
    const put = store.put.bind(store);
    store.put = async (j) => { stored.push(JSON.parse(JSON.stringify(j))); return put(j); };
    const { queue } = setup(undefined, { store });
    const { job } = await queue.submit({ ...base, idempotencyKey: "snap-1", documentRef: "R-31", data: receipt() });
    await queue.run(job.id);
    const final = await store.get(job.id);
    expect(final!.payload).toBeUndefined();
    expect(JSON.stringify(stored[0])).toContain(SENTINEL); // while queued the snapshot exists
    expect(JSON.stringify(final)).not.toContain(SENTINEL);
  });
  it("purge removes finished jobs older than the cutoff and keeps live ones", async () => {
    const { queue } = setup();
    const done = (await queue.submit({ ...base, idempotencyKey: "p-1", documentRef: "R-32", data: receipt() })).job;
    await queue.run(done.id);
    const queued = (await queue.submit({ ...base, idempotencyKey: "p-2", documentRef: "R-33", data: receipt() })).job;
    now += 10_000;
    expect(await queue.purge(5_000)).toEqual([done.id]);
    expect((await queue.get(queued.id))!.state).toBe("QUEUED");
  });
  it("only whitelisted, id-like fields reach the logger", async () => {
    expect(safeFields({ jobId: "pj_ab12", patient: "Ahmed", state: "DONE", note: "x", code: "TIMEOUT", templateId: "has space", attempt: 2, retryable: true })).toEqual({ jobId: "pj_ab12", state: "DONE", code: "TIMEOUT", attempt: 2, retryable: true });
  });
});

describe("templates are used through the registry only", () => {
  it("built-in ids and versions", () => {
    const r = createTemplateRegistry([queueTicketTemplate, paymentReceiptTemplate]);
    expect(r.list()).toEqual([{ id: "thermal.payment-receipt", version: 1 }, { id: "thermal.queue-ticket", version: 1 }]);
    expect(() => r.register(queueTicketTemplate)).toThrow();
    expect(() => r.get("thermal.queue-ticket", 2)).toThrow(PrintError);
  });
});

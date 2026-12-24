import { AMBIGUOUS_OUTCOME_CODES, PrintError, classifyError, isPrintError, type PrintErrorCode } from "../errors";
import { defaultNumerals, normalizeLocale, type NumeralSystem, type PrintLocale } from "../locale";
import { createPdfRenderer, type PdfPorts, type PdfRenderer } from "../pdf/builder";
import { createDefaultTemplates, type TemplateRegistry } from "../templates";
import type { PaperSpec, RenderContext } from "../types";
import { deriveJobId, isValidDocumentRef, isValidIdempotencyKey } from "./id";
import { emit } from "./safe-log";
import { createMemoryStore } from "./store";
import { KUXF_PRINTING_FLAG, type FlagPort, type PrintJobMeta, type PrintJobStore, type PrintLogger, type PrinterPort, type StoredPrintJob, type TransactionPort } from "./types";

export interface PrintQueueDeps {
  printer: PrinterPort;
  store?: PrintJobStore;
  templates?: TemplateRegistry;
  /** Either a ready renderer or the ports to build one (Arabic font bytes, deflate, QR encoder). */
  pdf?: PdfRenderer;
  pdfPorts?: PdfPorts;
  flags?: FlagPort;
  logger?: PrintLogger;
  clock?: () => number;
  /** Attempts per job before a retryable failure becomes final. Default 5. */
  maxAttempts?: number;
}

export interface SubmitSpec {
  /** Same key, same job: submitting twice never creates or prints twice. See suggestIdempotencyKey. */
  idempotencyKey: string;
  templateId: string;
  templateVersion?: number;
  locale: PrintLocale | string;
  paper: PaperSpec;
  /** Opaque id of the business document. Never a name. */
  documentRef: string;
  /** The document content, validated by the template. Kept only until the job is DONE or CANCELLED. */
  data: unknown;
  copies?: number;
  /** ISO-8601 instant the document was issued. Default: the queue clock at creation. */
  issuedAt?: string;
  offsetMinutes?: number;
  numerals?: NumeralSystem;
  /** This is a deliberate extra copy of something printed before. */
  reprint?: boolean;
}

export type CommitSpec = Omit<SubmitSpec, "idempotencyKey" | "documentRef" | "data">;

export interface CommitAndPrintResult<D> {
  /** COMMITTED_NOW: this call ran the transaction. ALREADY_COMMITTED: a job record for the key existed, the transaction was NOT called. */
  transaction: "COMMITTED_NOW" | "ALREADY_COMMITTED";
  /** The transaction's own result; present only when committed now. */
  committed?: { documentRef: string; data: D };
  job?: PrintJobMeta;
  print: "DONE" | "FAILED" | "QUEUED" | "DISABLED" | "NOT_QUEUED" | "CANCELLED";
  errorCode?: PrintErrorCode;
}

export interface PrintQueue {
  submit(spec: SubmitSpec): Promise<{ job: PrintJobMeta; created: boolean }>;
  /** Render and print a QUEUED job. Safe to call again: a DONE job is never printed twice. */
  run(jobId: string): Promise<PrintJobMeta>;
  /** FAILED and retryable: re-render from the stored snapshot and print again. Never calls any transaction. */
  retry(jobId: string): Promise<PrintJobMeta>;
  cancel(jobId: string): Promise<PrintJobMeta>;
  get(jobId: string): Promise<PrintJobMeta | undefined>;
  list(): Promise<PrintJobMeta[]>;
  /** After a crash: RENDERING and PRINTING records become FAILED (retryable); a PRINTING one is flagged as a possible duplicate. */
  recoverInterrupted(): Promise<PrintJobMeta[]>;
  /** Remove finished or failed records and their snapshots older than `olderThanMs`. Returns the ids removed. */
  purge(olderThanMs: number): Promise<string[]>;
  /** Run the business transaction at most once per key, then print. A failed print is retried with `retry`, which never reaches the transaction again. */
  commitAndPrint<D>(input: { idempotencyKey: string; transaction: TransactionPort<D>; print: CommitSpec }): Promise<CommitAndPrintResult<D>>;
}

const FINAL: ReadonlySet<string> = new Set(["DONE", "CANCELLED", "SKIPPED"]);

export function createPrintQueue(deps: PrintQueueDeps): PrintQueue {
  const store = deps.store ?? createMemoryStore();
  const templates = deps.templates ?? createDefaultTemplates();
  const pdf = deps.pdf ?? createPdfRenderer(deps.pdfPorts);
  const clock = deps.clock ?? Date.now;
  const maxAttempts = deps.maxAttempts ?? 5;
  const locks = new Map<string, Promise<unknown>>();

  /** One operation at a time per key or job id inside this process. */
  function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    locks.set(key, tail);
    void tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
    return next;
  }

  const enabled = async (): Promise<boolean> => {
    if (!deps.flags) return true;
    try { return (await deps.flags.isEnabled(KUXF_PRINTING_FLAG)) !== false; } catch { return true; } // a broken flag client must not stop a receipt
  };
  const touch = (m: PrintJobMeta, patch: Partial<PrintJobMeta>): PrintJobMeta => ({ ...m, ...patch, updatedAt: clock() });
  const fields = (m: PrintJobMeta) => ({ jobId: m.id, state: m.state, templateId: m.templateId, templateVersion: m.templateVersion, locale: m.locale, paper: m.paper, attempt: m.attempts, copies: m.copies });

  async function createJob(spec: SubmitSpec, state: "QUEUED" | "SKIPPED" | "FAILED", error?: PrintErrorCode, withPayload = true): Promise<{ job: PrintJobMeta; created: boolean }> {
    if (!isValidIdempotencyKey(spec.idempotencyKey) || !isValidDocumentRef(spec.documentRef)) throw new PrintError("INVALID_DATA");
    const id = deriveJobId(spec.idempotencyKey);
    const existing = await store.get(id);
    if (existing) return { job: existing.meta, created: false };
    const locale = normalizeLocale(spec.locale as string);
    const copies = spec.copies ?? 1;
    if (!Number.isInteger(copies) || copies < 1 || copies > 5) throw new PrintError("INVALID_DATA");
    const template = withPayload ? templates.get(spec.templateId, spec.templateVersion) : undefined;
    if (template && !template.papers.includes(spec.paper)) throw new PrintError("UNSUPPORTED_PAPER");
    const issuedAt = spec.issuedAt ?? new Date(clock()).toISOString();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(issuedAt)) throw new PrintError("INVALID_DATA");
    let data: unknown;
    if (template) data = template.validate(spec.data);
    const now = clock();
    const meta: PrintJobMeta = {
      id, state, templateId: template?.id ?? spec.templateId, templateVersion: template?.version ?? spec.templateVersion ?? 0, locale, paper: spec.paper, documentRef: spec.documentRef, copies, attempts: 0,
      issuedAt, offsetMinutes: spec.offsetMinutes ?? 0, numerals: spec.numerals ?? defaultNumerals(locale), reprintRequested: spec.reprint === true, possibleDuplicate: false,
      ...(error ? { lastError: { code: error, retryable: false } } : {}), createdAt: now, updatedAt: now,
    };
    const stored: StoredPrintJob = withPayload && state === "QUEUED" ? { meta, payload: { data } } : { meta };
    await store.put(stored);
    emit(deps.logger, "print.job.created", fields(meta));
    return { job: meta, created: true };
  }

  function preflight(key: string, spec: CommitSpec): void {
    if (!isValidIdempotencyKey(key)) throw new PrintError("INVALID_DATA");
    const copies = spec.copies ?? 1;
    if (!Number.isInteger(copies) || copies < 1 || copies > 5) throw new PrintError("INVALID_DATA");
    const template = templates.get(spec.templateId, spec.templateVersion);
    if (!template.papers.includes(spec.paper)) throw new PrintError("UNSUPPORTED_PAPER");
  }

  const submit: PrintQueue["submit"] = async (spec) => {
    if (!(await enabled())) throw new PrintError("FEATURE_DISABLED");
    return locked(spec.idempotencyKey, () => createJob(spec, "QUEUED"));
  };

  async function load(id: string): Promise<StoredPrintJob> {
    const j = await store.get(id);
    if (!j) throw new PrintError("NOT_FOUND");
    return j;
  }

  /** `ambiguous`: the printer may have produced paper before the error (only true on the print step). */
  async function fail(job: StoredPrintJob, err: { code: PrintErrorCode; retryable: boolean }, ambiguousStep: boolean): Promise<PrintJobMeta> {
    const exhausted = job.meta.attempts >= maxAttempts;
    const meta = touch(job.meta, {
      state: "FAILED",
      lastError: { code: err.code, retryable: err.retryable && !exhausted },
      possibleDuplicate: job.meta.possibleDuplicate || (ambiguousStep && AMBIGUOUS_OUTCOME_CODES.has(err.code)),
    });
    await store.put({ meta, ...(job.payload ? { payload: job.payload } : {}) });
    emit(deps.logger, "print.job.failed", { ...fields(meta), code: err.code, retryable: meta.lastError!.retryable });
    return meta;
  }

  const execute = (jobId: string): Promise<PrintJobMeta> => locked(`job:${jobId}`, async () => {
    const job = await load(jobId);
    if (FINAL.has(job.meta.state)) return job.meta; // DONE is never printed twice
    if (job.meta.state !== "QUEUED") throw new PrintError("INVALID_STATE");
    if (!(await enabled())) throw new PrintError("FEATURE_DISABLED");
    if (!job.payload) return fail(job, { code: "INVALID_DATA", retryable: false }, false);
    const attempt = job.meta.attempts + 1;
    let meta = touch(job.meta, { state: "RENDERING", attempts: attempt });
    await store.put({ meta, payload: job.payload });
    emit(deps.logger, "print.job.attempt", fields(meta));
    let document;
    try {
      const template = templates.get(meta.templateId, meta.templateVersion); // RE-RENDER on every attempt, from the stored snapshot
      const ctx: RenderContext = {
        locale: meta.locale, paper: meta.paper, issuedAt: meta.issuedAt, offsetMinutes: meta.offsetMinutes, numerals: meta.numerals,
        reprint: meta.reprintRequested || meta.possibleDuplicate, attempt, pdf,
      };
      document = template.render(template.validate(job.payload.data), ctx);
    } catch (e) {
      return fail({ meta, payload: job.payload }, isPrintError(e) ? classifyError(e) : { code: "RENDER_FAILED", retryable: false }, false);
    }
    meta = touch(meta, { state: "PRINTING" });
    await store.put({ meta, payload: job.payload });
    try {
      await deps.printer.print({ jobId: meta.id, document, copies: meta.copies, attempt, reprint: meta.reprintRequested || meta.possibleDuplicate });
    } catch (e) {
      return fail({ meta, payload: job.payload }, classifyError(e), true);
    }
    const { lastError: _cleared, ...rest } = meta;
    const done = touch(rest, { state: "DONE" });
    await store.put({ meta: done }); // snapshot dropped: the document content does not outlive the print
    emit(deps.logger, "print.job.done", fields(done));
    return done;
  });

  const retry: PrintQueue["retry"] = (jobId) => locked(`retry:${jobId}`, async () => {
    const job = await load(jobId);
    if (job.meta.state !== "FAILED") throw new PrintError("INVALID_STATE");
    if (job.meta.attempts >= maxAttempts) throw new PrintError("MAX_ATTEMPTS");
    if (!job.meta.lastError?.retryable) throw new PrintError("INVALID_STATE");
    await store.put({ meta: touch(job.meta, { state: "QUEUED" }), ...(job.payload ? { payload: job.payload } : {}) });
    return execute(jobId);
  });

  const queue: PrintQueue = {
    submit,
    run: (jobId) => execute(jobId),
    retry,
    async cancel(jobId) {
      return locked(`job:${jobId}`, async () => {
        const job = await load(jobId);
        if (job.meta.state === "DONE" || job.meta.state === "SKIPPED") throw new PrintError("INVALID_STATE");
        const meta = touch(job.meta, { state: "CANCELLED" });
        await store.put({ meta });
        return meta;
      });
    },
    async get(jobId) { return (await store.get(jobId))?.meta; },
    list: () => store.list(),
    async recoverInterrupted() {
      const out: PrintJobMeta[] = [];
      for (const m of await store.list()) {
        if (m.state !== "RENDERING" && m.state !== "PRINTING") continue;
        const job = await load(m.id);
        const meta = touch(job.meta, { state: "FAILED", lastError: { code: "UNKNOWN", retryable: job.meta.attempts < maxAttempts }, possibleDuplicate: job.meta.possibleDuplicate || m.state === "PRINTING" });
        await store.put({ meta, ...(job.payload ? { payload: job.payload } : {}) });
        out.push(meta);
      }
      return out;
    },
    async purge(olderThanMs) {
      const cutoff = clock() - olderThanMs;
      const removed: string[] = [];
      for (const m of await store.list()) {
        if (m.state === "QUEUED" || m.state === "RENDERING" || m.state === "PRINTING") continue;
        if (m.updatedAt <= cutoff) { await store.delete(m.id); removed.push(m.id); }
      }
      return removed;
    },
    async commitAndPrint(input) {
      // Everything that can be checked without the transaction's result is checked BEFORE the transaction runs: a bad key, template, paper or copy count never costs a commit.
      preflight(input.idempotencyKey, input.print);
      return locked(input.idempotencyKey, async () => {
        const id = deriveJobId(input.idempotencyKey);
        const existing = await store.get(id);
        if (existing) {
          // The transaction already ran for this key. Only the print side may move.
          let job = existing.meta;
          try {
            if (job.state === "QUEUED") job = await execute(id);
            else if (job.state === "FAILED" && job.lastError?.retryable && job.attempts < maxAttempts) job = await retry(id);
          } catch (e) {
            if (!(isPrintError(e) && e.code === "FEATURE_DISABLED")) throw e;
            return { transaction: "ALREADY_COMMITTED" as const, job, print: "DISABLED" as const, errorCode: "FEATURE_DISABLED" as const };
          }
          return { transaction: "ALREADY_COMMITTED" as const, job, print: summarize(job), ...(job.lastError ? { errorCode: job.lastError.code } : {}) };
        }
        const result = await input.transaction.commit({ idempotencyKey: input.idempotencyKey }); // the ONE call; its errors propagate unchanged and leave no job
        const committed = { documentRef: result.documentRef, data: result.data };
        const refOk = isValidDocumentRef(result.documentRef);
        const spec: SubmitSpec = { ...input.print, idempotencyKey: input.idempotencyKey, documentRef: refOk ? result.documentRef : "invalid-ref", data: result.data };
        if (!(await enabled())) {
          // Printing is off: business goes on. A SKIPPED record keeps the key consumed so nothing is committed twice.
          const { job } = await createJob(spec, "SKIPPED", undefined, false).catch(() => ({ job: undefined }));
          return { transaction: "COMMITTED_NOW" as const, committed, ...(job ? { job } : {}), print: "DISABLED" as const, errorCode: "FEATURE_DISABLED" as const };
        }
        let created: { job: PrintJobMeta };
        try {
          if (!refOk) throw new PrintError("INVALID_DATA");
          created = await createJob(spec, "QUEUED");
        } catch (e) {
          // The transaction is committed but the print request is unusable (bad template data, unknown template). Consume the key with a final FAILED record; never re-commit.
          const code = classifyError(e).code;
          const rec = await createJob({ ...spec, data: undefined }, "FAILED", code, false).catch(() => undefined);
          return { transaction: "COMMITTED_NOW" as const, committed, ...(rec ? { job: rec.job } : {}), print: "NOT_QUEUED" as const, errorCode: code };
        }
        const job = await execute(created.job.id);
        return { transaction: "COMMITTED_NOW" as const, committed, job, print: summarize(job), ...(job.lastError ? { errorCode: job.lastError.code } : {}) };
      });
    },
  };
  return queue;
}

function summarize(j: PrintJobMeta): CommitAndPrintResult<unknown>["print"] {
  return j.state === "DONE" ? "DONE" : j.state === "FAILED" ? "FAILED" : j.state === "CANCELLED" ? "CANCELLED" : j.state === "SKIPPED" ? "DISABLED" : "QUEUED";
}

import { makeForm, OWNER, BASE_VALUES } from "./helpers";
import { SmartFormsError } from "../../../packages/smart-forms/src";
import type { DraftPersistencePort } from "../../../packages/smart-forms/src/types";

describe("dirty-state tracking (server baseline vs local draft)", () => {
  it("starts clean with no dirty fields and no unsaved local changes", () => {
    const { form } = makeForm();
    const s = form.getSnapshot();
    expect(s.isDirty).toBe(false);
    expect(s.dirtyFields).toEqual([]);
    expect(s.hasUnsavedLocalChanges).toBe(false);
  });

  it("tracks dirty fields top-level and returns to clean when reverted to server baseline", () => {
    const { form } = makeForm();
    form.setField("note", "edited");
    let s = form.getSnapshot();
    expect(s.isDirty).toBe(true);
    expect(s.dirtyFields).toEqual(["note"]);
    form.setField("note", BASE_VALUES.note);
    s = form.getSnapshot();
    expect(s.isDirty).toBe(false);
    expect(s.dirtyFields).toEqual([]);
  });

  it("treats reordered object keys as equal (no false dirty)", () => {
    const { form } = makeForm({ initialValues: { a: { x: 1, y: 2 } } });
    form.setField("a", { y: 2, x: 1 });
    expect(form.getSnapshot().isDirty).toBe(false);
  });

  it("local autosave saves a local draft WITHOUT marking it clean against the server baseline", async () => {
    const { form } = makeForm();
    form.setField("note", "local draft text");
    const out = await form.saveNow();
    expect(out.status).toBe("saved");
    const s = form.getSnapshot();
    expect(s.hasUnsavedLocalChanges).toBe(false);
    expect(s.isDirty).toBe(true);
    expect(s.baseRevision).toBe("rev-1");
  });

  it("completeAfterServerAccept advances server baseline explicitly and clears local draft", async () => {
    const { form, persistence } = makeForm();
    form.setField("note", "validated by server");
    await form.saveNow();
    const s = await form.completeAfterServerAccept({ values: { ...BASE_VALUES, note: "validated by server" }, baseRevision: "rev-2" });
    expect(s.isDirty).toBe(false);
    expect(s.baseRevision).toBe("rev-2");
    expect(await persistence.load(OWNER, "visit-note")).toBeNull();
  });
});

describe("coalesced idempotent autosave", () => {
  it("debounces rapid edits into one save at dueAtMs", async () => {
    const { form, clock, persistence } = makeForm();
    form.setField("note", "one");
    clock.advance(200);
    form.setField("note", "two");
    clock.advance(200);
    form.setField("note", "three");
    let out = await form.tick();
    expect(out.status).toBe("scheduled");
    expect(persistence.saveCalls).toBe(0);
    clock.advance(499);
    await form.tick();
    expect(persistence.saveCalls).toBe(0);
    clock.advance(1);
    out = await form.tick();
    expect(out.status).toBe("saved");
    expect(persistence.saveCalls).toBe(1);
    expect(persistence.load).toBeDefined();
  });

  it("respects maxWaitMs even when edits keep arriving inside debounce windows", async () => {
    const { form, clock, persistence } = makeForm();
    form.setField("note", "0");
    for (let i = 1; i <= 4; i++) {
      clock.advance(400);
      form.setField("note", String(i));
    }
    clock.advance(400); // 2000ms since first edit -> maxWait reached, last debounce also reached or not
    await form.tick();
    expect(persistence.saveCalls).toBe(1);
  });

  it("saveNow is idempotent: identical content never writes a second time", async () => {
    const { form, persistence } = makeForm();
    form.setField("note", "same content");
    await form.saveNow();
    const before = persistence.saveCalls;
    const again = await form.saveNow();
    expect(again.status).toBe("unchanged");
    expect(persistence.saveCalls).toBe(before);
    expect((await form.tick()).status).toBe("unchanged");
  });

  it("serializes saves during an in-flight save and coalesces follow-up edits into at most one extra save", async () => {
    const persistence = createControlledPersistence();
    const { form } = makeForm({ persistence });
    form.setField("note", "v1");
    const first = form.saveNow();
    await persistence.hold.started;
    form.setField("note", "v2");
    form.setField("note", "v3");
    const second = form.saveNow();
    persistence.hold.release();
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1.status).toBe("saved");
    expect(r2.status).toBe("saved");
    expect(persistence.maxConcurrentSaves).toBe(1);
    expect(persistence.saveCalls).toBe(2);
    expect(form.getSnapshot().values.note).toBe("v3");
    expect(form.getSnapshot().hasUnsavedLocalChanges).toBe(false);
  });

  it("retries transient storage errors with bounded backoff and stable idempotencyKey, then stops at maxAttempts", async () => {
    const { form, clock, persistence } = makeForm();
    persistence.failNextSaves(5, new Error("transient disk busy"));
    form.setField("note", "retry me");
    const keyBefore = form.getIdempotencyKey();
    const r1 = await form.saveNow();
    expect(r1.status).toBe("retry_scheduled");
    expect(form.getSnapshot().dueAtMs).not.toBeNull();
    clock.advance(100);
    const r2 = await form.saveNow(); // saveNow attempts immediately and consumes next failure
    expect(r2.status).toBe("retry_scheduled");
    const r3 = await form.saveNow();
    expect(r3).toMatchObject({ status: "failed", attempts: 3 });
    // After maxAttempts it stops until a new edit or another explicit saveNow round.
    expect(persistence.saveCalls).toBe(3);
    expect(form.getIdempotencyKey()).toBe(keyBefore);
  });

  it("succeeds on a retry within maxAttempts and preserves the same idempotencyKey", async () => {
    const { form, persistence } = makeForm();
    persistence.failNextSaves(1, new Error("temporary lock"));
    form.setField("note", "persist after retry");
    const first = await form.saveNow();
    expect(first.status).toBe("retry_scheduled");
    const second = await form.saveNow();
    expect(second.status).toBe("saved");
    if (second.status !== "saved") throw new Error("expected saved outcome");
    expect(second.draft.idempotencyKey).toBe(form.getIdempotencyKey());
    const loaded = await persistence.load(OWNER, "visit-note");
    expect(loaded?.idempotencyKey).toBe(form.getIdempotencyKey());
  });

  it("does not waste retries on non-retryable vault/validation errors", async () => {
    const { form, persistence } = makeForm();
    persistence.failNextSaves(5, new SmartFormsError("SMART_FORMS_VAULT_UNENCRYPTED"));
    form.setField("note", "no plaintext");
    const r = await form.saveNow();
    expect(r.status).toBe("failed");
    expect(persistence.saveCalls).toBe(1);
  });

  it("kill switch off stops autosave and saveNow writes, keeps stored drafts, and resumes cleanly when re-enabled", async () => {
    let enabled = true;
    const { form, clock, persistence } = makeForm({ isEnabled: () => enabled });
    form.setField("note", "before off");
    await form.saveNow();
    const stored = await persistence.load(OWNER, "visit-note");
    enabled = false;
    form.setField("note", "while off");
    clock.advance(10_000);
    expect((await form.tick()).status).toBe("disabled");
    expect((await form.saveNow()).status).toBe("disabled");
    expect(persistence.saveCalls).toBe(1);
    expect(await persistence.load(OWNER, "visit-note")).toEqual(stored);
    enabled = true;
    expect((await form.saveNow()).status).toBe("saved");
  });
});

function createControlledPersistence(): DraftPersistencePort & { saveCalls: number; maxConcurrentSaves: number; hold: { started: Promise<void>; release: () => void } } {
  const store = new Map<string, { revision: number; values: Record<string, unknown>; idempotencyKey: string; createdAtMs: number; updatedAtMs: number; owner: string; formId: string; product: string; kind: string; baseRevision: string | null }>();
  let startedResolve!: () => void;
  let releaseResolve!: () => void;
  const started = new Promise<void>((r) => { startedResolve = r; });
  const released = new Promise<void>((r) => { releaseResolve = r; });
  let usedHold = false;
  const api = {
    saveCalls: 0, maxConcurrentSaves: 0, hold: { started, release: () => releaseResolve() },
    async load(owner: string, formId: string) { const v = store.get(`${owner}|${formId}`); return v ? { ...v, values: { ...v.values } } : null; },
    async save(input: { owner: string; formId: string; product: string; kind: string; values: Record<string, unknown>; baseRevision: string | null; expectedRevision: number | null; idempotencyKey: string; nowMs: number }) {
      api.saveCalls++;
      const k = `${input.owner}|${input.formId}`;
      const prev = store.get(k);
      if ((prev?.revision ?? null) !== input.expectedRevision) { const e = new Error("SMART_FORMS_CONFLICT"); (e as { code?: string }).code = "SMART_FORMS_CONFLICT"; throw e; }
      const next = { ...input, revision: prev ? prev.revision + 1 : 1, createdAtMs: prev?.createdAtMs ?? input.nowMs, updatedAtMs: input.nowMs };
      store.set(k, next);
      return { ...next, values: { ...next.values } };
    },
    async remove(owner: string, formId: string) { return store.delete(`${owner}|${formId}`); },
  };
  const origSave = api.save;
  let active = 0;
  api.save = async (input) => {
    active++; api.maxConcurrentSaves = Math.max(api.maxConcurrentSaves, active);
    try {
      if (!usedHold) { usedHold = true; startedResolve(); await released; }
      return await origSave(input);
    } finally { active--; }
  };
  return api;
}

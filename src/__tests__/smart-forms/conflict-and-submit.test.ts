import { makeForm, makePersistence, OWNER, BASE_VALUES } from "./helpers";
import { createSmartForm } from "../../../packages/smart-forms/src";
import { createManualClock, createSequentialIds } from "../../../packages/smart-forms/src/testing";

describe("compare-and-set conflict parking (never last-write-wins)", () => {
  it("parks a stale writer on conflict, never overwrites stored data, and stops further autosave writes", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    const b = makeForm({ persistence }).form;
    a.setField("note", "from A");
    const ra = await a.saveNow();
    expect(ra.status).toBe("saved");
    const storedAfterA = await persistence.load(OWNER, "visit-note");

    b.setField("note", "stale local from B");
    const rb = await b.saveNow();
    expect(rb.status).toBe("conflict");
    expect(b.getSnapshot().conflictParked).toBe(true);
    expect(b.getSnapshot().values.note).toBe("stale local from B"); // local edits preserved in memory
    expect((await persistence.load(OWNER, "visit-note"))?.values.note).toBe("from A");

    const writesBefore = persistence.saveCalls;
    const c = makeForm({ persistence }).clock;
    await b.tick();
    expect((await b.saveNow()).status).toBe("conflict");
    expect(persistence.saveCalls).toBe(writesBefore);
    expect((await persistence.load(OWNER, "visit-note"))?.values.note).toBe("from A");
    void c;
    void storedAfterA;
  });

  it("resolveConflict requires humanConfirmed === true and reload_stored takes stored copy cleanly", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    const b = makeForm({ persistence }).form;
    a.setField("note", "A stored");
    await a.saveNow();
    b.setField("note", "B local");
    await b.saveNow();

    await expect(b.resolveConflict({ action: "reload_stored", humanConfirmed: false })).rejects.toMatchObject({ code: "SMART_FORMS_REVIEW_REQUIRED" });
    expect(b.getSnapshot().conflictParked).toBe(true);

    const after = await b.resolveConflict({ action: "reload_stored", humanConfirmed: true });
    expect(after.conflictParked).toBe(false);
    expect(after.values.note).toBe("A stored");
    expect(after.hasUnsavedLocalChanges).toBe(false);
    expect((await persistence.load(OWNER, "visit-note"))?.values.note).toBe("A stored");
  });

  it("keep_local_explicit saves local values only after explicit human confirmation and resumes CAS from latest revision", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    const b = makeForm({ persistence }).form;
    a.setField("note", "A first");
    await a.saveNow();
    b.setField("note", "B chosen by person");
    await b.saveNow();

    const resolved = await b.resolveConflict({ action: "keep_local_explicit", humanConfirmed: true });
    expect(resolved.conflictParked).toBe(false);
    expect((await persistence.load(OWNER, "visit-note"))?.values.note).toBe("B chosen by person");
    // Subsequent autosave works from the new revision without conflict.
    b.setField("note", "B follow-up");
    expect((await b.saveNow()).status).toBe("saved");
  });

  it("second controller instance restores persisted draft on init with same idempotencyKey and keeps dirty vs server baseline", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    a.setField("note", "restorable draft");
    await a.saveNow();
    const stored = await persistence.load(OWNER, "visit-note");
    expect(stored).not.toBeNull();
    const loadsBeforeInit = persistence.loadCalls;

    const { clock, ids } = makeForm({ persistence });
    const b = createSmartForm({
      formId: "visit-note", owner: OWNER, product: "clinic", kind: "visit-note.draft-save",
      initialValues: { ...BASE_VALUES }, baseRevision: "rev-1", persistence, now: clock.now, newId: ids.next,
    });
    const [s1, s2] = await Promise.all([b.init(), b.init()]);
    expect(s1.values.note).toBe("restorable draft");
    expect(s1.hasUnsavedLocalChanges).toBe(false);
    expect(s1.isDirty).toBe(true); // local draft differs from server baseline: not a record yet
    expect(s1.lastSavedRevision).toBe(stored!.revision);
    expect(b.getIdempotencyKey()).toBe(stored!.idempotencyKey);
    expect(persistence.loadCalls - loadsBeforeInit).toBe(1); // concurrent init() shares one load
    expect(s2.values.note).toBe("restorable draft");
  });
});

describe("human submit, validation and class C non-finality", () => {
  it.each([false, undefined, "yes" as unknown as boolean, 1 as unknown as boolean])("prepareSubmit refuses humanConfirmed=%p with SMART_FORMS_REVIEW_REQUIRED and zero saves", async (val) => {
    const { form, persistence } = makeForm();
    form.setField("note", "edited");
    await expect(form.prepareSubmit({ humanConfirmed: val as boolean, method: "PATCH", path: "/encounters/e1" })).rejects.toMatchObject({ code: "SMART_FORMS_REVIEW_REQUIRED" });
    expect(persistence.saveCalls).toBe(0);
    expect(form.getSnapshot().isDirty).toBe(true);
  });

  it("prepareSubmit returns a class C human-confirmed handoff object and never marks server-clean or calls a transport", async () => {
    const { form, persistence } = makeForm();
    form.setField("note", "ready for review submit");
    const p = await form.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "/encounters/e1" });
    expect(p.opClass).toBe("C");
    expect(p.humanConfirmed).toBe(true);
    expect(p.baseRevision).toBe("rev-1");
    expect(p.idempotencyKey).toBe(form.getIdempotencyKey());
    expect(p.draftRevision).toBeGreaterThanOrEqual(1);
    expect(p.values.note).toBe("ready for review submit");
    expect(p.path).toBe("/encounters/e1");
    expect(p.method).toBe("PATCH");
    // Still not a record on server until explicit server acceptance.
    expect(form.getSnapshot().isDirty).toBe(true);
    expect(await persistence.load(OWNER, "visit-note")).not.toBeNull();
    expect(typeof (form as unknown as Record<string, unknown>).send).toBe("undefined");
  });

  it("prepareSubmit persists latest unsaved edits first so draftRevision matches submitted values", async () => {
    const { form, persistence } = makeForm();
    form.setField("note", "unsaved edit");
    const p = await form.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "/encounters/e1" });
    const stored = await persistence.load(OWNER, "visit-note");
    expect(stored?.revision).toBe(p.draftRevision);
    expect(stored?.values.note).toBe("unsaved edit");
  });

  it("client validation blocks submit but NEVER blocks local draft autosave (incomplete drafts can be saved)", async () => {
    const { form } = makeForm({ validate: (v: { note: string }): Record<string, string> => (v.note.trim().length === 0 ? { note: "required" } : {}) });
    form.setField("note", "   ");
    expect(form.getSnapshot().fieldErrors).toEqual({ note: "required" });
    expect((await form.saveNow()).status).toBe("saved"); // draft autosave allows incomplete forms
    await expect(form.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "/encounters/e1" })).rejects.toMatchObject({ code: "SMART_FORMS_VALIDATION_FAILED" });
  });

  it("refuses prepareSubmit while conflict parked, when disabled, or with invalid path", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    const b = makeForm({ persistence }).form;
    a.setField("note", "A"); await a.saveNow();
    b.setField("note", "B"); await b.saveNow();
    await expect(b.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "/x" })).rejects.toMatchObject({ code: "SMART_FORMS_CONFLICT_PARKED" });

    let on = false;
    const { form } = makeForm({ isEnabled: () => on });
    await expect(form.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "/x" })).rejects.toMatchObject({ code: "SMART_FORMS_DISABLED" });
    on = true;
    await expect(form.prepareSubmit({ humanConfirmed: true, method: "PATCH", path: "" })).rejects.toMatchObject({ code: "SMART_FORMS_CONFIG_INVALID" });
  });

  it("discardLocalDraft requires human confirmation, removes draft and reverts in-memory values to baseline; purgeAtSignOut always cleans local draft", async () => {
    const { form, persistence } = makeForm();
    form.setField("note", "to discard");
    await form.saveNow();
    await expect(form.discardLocalDraft({ humanConfirmed: false })).rejects.toMatchObject({ code: "SMART_FORMS_REVIEW_REQUIRED" });
    expect(await persistence.load(OWNER, "visit-note")).not.toBeNull();

    const afterDiscard = await form.discardLocalDraft({ humanConfirmed: true });
    expect(afterDiscard.isDirty).toBe(false);
    expect(afterDiscard.values.note).toBe(BASE_VALUES.note);
    expect(await persistence.load(OWNER, "visit-note")).toBeNull();

    form.setField("note", "sign-out purge me");
    await form.saveNow();
    await form.purgeAtSignOut();
    expect(await persistence.load(OWNER, "visit-note")).toBeNull();
    expect(form.getSnapshot().values.note).toBe(BASE_VALUES.note);
  });

  it("purgeAtSignOut works while the kill switch is disabled and never touches other owners", async () => {
    const persistence = makePersistence();
    const a = makeForm({ persistence }).form;
    a.setField("note", "owner A data");
    await a.saveNow();

    const other = makeForm({ persistence, owner: "other-owner" }).form;
    expect(await other.init()).toMatchObject({ values: { note: BASE_VALUES.note } }); // other owner sees only baseline, not A's draft
    expect(await persistence.load("other-owner", "visit-note")).toBeNull();

    await other.purgeAtSignOut(); // owner isolation: cannot delete owner A's draft
    expect(await persistence.load(OWNER, "visit-note")).not.toBeNull();

    a.setField("note", "A again");
    await a.saveNow();
    await a.purgeAtSignOut();
    expect(await persistence.load(OWNER, "visit-note")).toBeNull();
  });
});

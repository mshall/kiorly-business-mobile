import { buildQuietPayload, routeNotificationTap, dispatchClassBAck, type ClassBAckOperation } from "../../../packages/notification-actions/src";
import { createAckLedgerFake, createSendSpy } from "../../../packages/notification-actions/src/testing";
import { makeDeepLinksFixture, baseInput } from "./helpers";

const ERR_SECRET = "NATIVE_ACK_ERROR_SECRET_991";

async function makeAckOperation(ackKey = "ackkey123456"): Promise<ClassBAckOperation> {
  const { links, tapDeps } = makeDeepLinksFixture();
  const b = buildQuietPayload({ ...baseInput(), actionIds: ["open", "acknowledge"], ackKey }, links);
  if (b.status !== "ok") throw new Error("expected ok");
  const t = routeNotificationTap({ data: b.payload, actionId: "acknowledge" }, tapDeps);
  if (t.status !== "ack") throw new Error("expected ack operation");
  return t.operation;
}

describe("class B acknowledgements (replay safe by key)", () => {
  it("5 sequential replays of the same key send once and return 4 duplicate outcomes", async () => {
    const op = await makeAckOperation();
    const ledger = createAckLedgerFake();
    const send = createSendSpy();
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await dispatchClassBAck(op, { ledger, send }));
    expect(results[0].status).toBe("sent");
    expect(results.slice(1).every((r) => r.status === "duplicate")).toBe(true);
    expect(send.calls).toHaveLength(1);
    expect(ledger.claimCalls.length).toBe(5);
  });

  it("20 concurrent Promise.all replays send AT MOST ONCE (atomic claim before first await)", async () => {
    const op = await makeAckOperation("concurrentkey1");
    const ledger = createAckLedgerFake();
    const send = createSendSpy();
    const out = await Promise.all(Array.from({ length: 20 }, () => dispatchClassBAck(op, { ledger, send })));
    expect(out.filter((r) => r.status === "sent")).toHaveLength(1);
    expect(out.filter((r) => r.status === "duplicate")).toHaveLength(19);
    expect(send.calls).toHaveLength(1);
  });

  it("dedupes by idempotencyKey across distinct operation objects (key-based, not object-identity)", async () => {
    const op1 = await makeAckOperation("sharedkey99");
    const op2 = await makeAckOperation("sharedkey99");
    expect(op1).not.toBe(op2);
    expect(op1.idempotencyKey).toBe(op2.idempotencyKey);
    const ledger = createAckLedgerFake();
    const send = createSendSpy();
    await dispatchClassBAck(op1, { ledger, send });
    const r2 = await dispatchClassBAck(op2, { ledger, send });
    expect(r2.status).toBe("duplicate");
    expect(send.calls).toHaveLength(1);
  });

  it("different ackKeys produce distinct sends", async () => {
    const op1 = await makeAckOperation("key-one-0001");
    const op2 = await makeAckOperation("key-two-0002");
    const ledger = createAckLedgerFake();
    const send = createSendSpy();
    await dispatchClassBAck(op1, { ledger, send });
    await dispatchClassBAck(op2, { ledger, send });
    expect(send.calls).toHaveLength(2);
  });

  it("refuses non-class-B operations (E, D, C or wrong kind) with zero ledger or send calls", async () => {
    const base = await makeAckOperation();
    for (const bad of [
      { ...base, opClass: "E" },
      { ...base, opClass: "D" },
      { ...base, opClass: "C" },
      { ...base, kind: "payment.take" },
    ] as unknown as ClassBAckOperation[]) {
      const ledger = createAckLedgerFake();
      const send = createSendSpy();
      const r = await dispatchClassBAck(bad, { ledger, send });
      expect(r).toMatchObject({ status: "refused", reason: "class_not_b" });
      expect(ledger.claimCalls).toHaveLength(0);
      expect(send.calls).toHaveLength(0);
    }
  });

  it("kill switch off returns disabled without ledger or send calls", async () => {
    const op = await makeAckOperation();
    const ledger = createAckLedgerFake();
    const send = createSendSpy();
    const r = await dispatchClassBAck(op, { ledger, send }, { isEnabled: () => false });
    expect(r.status).toBe("disabled");
    expect(ledger.claimCalls).toHaveLength(0);
    expect(send.calls).toHaveLength(0);
  });

  it("ledger claim failure fails closed (never sends when dedupe state unknown) and never leaks error text", async () => {
    const op = await makeAckOperation();
    const ledger = createAckLedgerFake(new Error(`ledger down ${ERR_SECRET}`));
    const send = createSendSpy();
    const r = await dispatchClassBAck(op, { ledger, send });
    expect(r).toMatchObject({ status: "failed", reason: "ledger_failed" });
    expect(send.calls).toHaveLength(0);
    expect(JSON.stringify(r)).not.toContain(ERR_SECRET);
  });

  it("send false or throwing returns clean failed outcome with no error text leakage", async () => {
    for (const sendFake of [createSendSpy(undefined, { result: false }), createSendSpy(undefined, { error: new Error(`send err ${ERR_SECRET}`) })]) {
      const op = await makeAckOperation(`skey-${Math.floor(1000 + 1)}`);
      const r = await dispatchClassBAck(op, { ledger: createAckLedgerFake(), send: sendFake });
      expect(r).toMatchObject({ status: "failed", reason: "send_failed" });
      expect(JSON.stringify(r)).not.toContain(ERR_SECRET);
    }
  });
});

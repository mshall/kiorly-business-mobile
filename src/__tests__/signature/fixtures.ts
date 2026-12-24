import type { BuildReceiptInput } from "../../../packages/signature/src";

export const TEXT = "I agree that the clinic may share my record with the pharmacy I choose.\nI can withdraw at any time.";
export const SUBJECT = "subj_7f3a9c21d4";
export const base = (over: Partial<BuildReceiptInput> = {}): BuildReceiptInput => ({
  receiptId: "rcpt_0001a2b3c4", tenantRef: "org_ab12cd34ef", subjectRef: SUBJECT, signer: { role: "SUBJECT", ref: SUBJECT },
  purpose: "RECORD_SHARING", scopes: ["results", "demographics"],
  document: { documentId: "record-sharing", version: "3", locale: "en", text: TEXT },
  method: "TAP_ACKNOWLEDGE", recordedAtMs: Date.UTC(2026, 11, 26, 10, 0, 0, 123), ...over,
});

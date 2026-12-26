import fs from "fs";
import path from "path";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "@/theme";
import { ProviderPayRecoveryContent } from "@/components/provider-pay-recovery";
import { providerPayLabels, PROVIDER_PAY_LABELS, PROVIDER_PAY_LABELS_REVIEW_STATUS } from "@/lib/providerPayLabels";
import { createFixturePayRecoveryApi, SYNTHETIC_PROVIDER_SNAPSHOT } from "@/lib/providerPayFixtures";
import {
  DISPUTE_REASON_CODES, NOT_INTEGRATED_CODE, PROVIDER_VIEWS_FLAG_KEY,
  appealReasonLabelKey, buildProviderIdempotencyKey, buildProviderPayViewModel, disputeReasonLabelKey,
  formatMinorDisplay, payoutNetConsistent, providerHoldView, providerLegalGateForCountry, providerViewsFlagOn,
  runAppealAttempt, runDisputeAttempt, runDownloadAttempt, validateReasonedDraft,
  type DisputeDraftInput, type PayActionResult, type PayRecoveryApi, type UpcomingPayoutRow,
} from "@/lib/providerPayRecoveryModel";
import { isKuxfOn, KUXF_WALLET, PAY_PROVIDER_VIEWS, resetKuxfFlagsForTests, setKuxfFlagSnapshot } from "@/lib/kuxfFlags";

const en = PROVIDER_PAY_LABELS.en;

const show = (props: Partial<React.ComponentProps<typeof ProviderPayRecoveryContent>> = {}) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ThemeProvider>
      <ProviderPayRecoveryContent lang="en" {...props} />
    </ThemeProvider>
  </SafeAreaProvider>,
);

const stubApi = (overrides: Partial<PayRecoveryApi> = {}): PayRecoveryApi => ({
  getProviderSnapshot: jest.fn(async () => SYNTHETIC_PROVIDER_SNAPSHOT),
  downloadStatement: jest.fn(async () => ({ ok: false as const, code: NOT_INTEGRATED_CODE })),
  submitDispute: jest.fn(async () => ({ ok: false as const, code: NOT_INTEGRATED_CODE })),
  submitAppeal: jest.fn(async () => ({ ok: false as const, code: NOT_INTEGRATED_CODE })),
  ...overrides,
});

beforeEach(() => { resetKuxfFlagsForTests(); });
afterAll(() => resetKuxfFlagsForTests());

describe("PAY-UI-U12 PR 2 provider recovery model and labels", () => {
  it("four-language labels have identical complete keys and MACHINE_DRAFT review status", () => {
    expect(PROVIDER_PAY_LABELS_REVIEW_STATUS).toEqual({ ar: "MACHINE_DRAFT", en: "MACHINE_DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" });
    const keys = Object.keys(PROVIDER_PAY_LABELS.en).sort();
    expect(keys.length).toBeGreaterThan(60);
    for (const l of ["ar", "en", "fr", "es"] as const) {
      expect(Object.keys(PROVIDER_PAY_LABELS[l]).sort()).toEqual(keys);
      for (const v of Object.values(PROVIDER_PAY_LABELS[l])) expect(v.trim().length).toBeGreaterThanOrEqual(3);
    }
    expect(providerPayLabels("zz").title).toBe(PROVIDER_PAY_LABELS.en.title);
    expect(providerPayLabels("ar-EG").title).toBe(PROVIDER_PAY_LABELS.ar.title);
  });

  it("flag default ON: only explicit false disables provider views", () => {
    expect(PROVIDER_VIEWS_FLAG_KEY).toBe("pay.provider_balance_views_v1");
    expect(PAY_PROVIDER_VIEWS).toBe(PROVIDER_VIEWS_FLAG_KEY);
    expect(providerViewsFlagOn(undefined)).toBe(true);
    expect(providerViewsFlagOn(null)).toBe(true);
    expect(providerViewsFlagOn(true)).toBe(true);
    expect(providerViewsFlagOn(false)).toBe(false);
    expect(isKuxfOn(PAY_PROVIDER_VIEWS)).toBe(true);
    setKuxfFlagSnapshot([{ [PAY_PROVIDER_VIEWS]: false }]);
    expect(isKuxfOn(PAY_PROVIDER_VIEWS)).toBe(false);
    expect(isKuxfOn(KUXF_WALLET)).toBe(true);
    setKuxfFlagSnapshot([{}]);
    expect(isKuxfOn(PAY_PROVIDER_VIEWS)).toBe(true);
  });

  it("cross-country legal gate guard forces INACTIVE_UNVALIDATED for country mismatch", () => {
    const saGate = { country: "SA", state: "ACTIVE" as const, missingKeys: [] as const };
    expect(providerLegalGateForCountry(saGate, "SA").state).toBe("ACTIVE");
    const egGate = providerLegalGateForCountry(saGate, "EG");
    expect(egGate.state).toBe("INACTIVE_UNVALIDATED");
    expect(egGate.missingKeys).toEqual(["EG.countryOverlay"]);
  });

  it("unvalidated hold hides class and reason keys and shows neutral labels only", () => {
    const validated = SYNTHETIC_PROVIDER_SNAPSHOT.holds[0];
    const unvalidated = SYNTHETIC_PROVIDER_SNAPSHOT.holds[1];
    const vOk = providerHoldView(validated);
    expect(vOk.showClassAndReason).toBe(true);
    expect(vOk.classLabelKey).toBe("classDispute");
    expect(vOk.reasonLabelKey).toBe("reasonDocs");
    const vNo = providerHoldView(unvalidated);
    expect(vNo.showClassAndReason).toBe(false);
    expect(vNo.classLabelKey).toBeNull();
    expect(vNo.reasonLabelKey).toBeNull();
    expect(vNo.legalKey).toBe("noticeUnvalidated");

    const vm = buildProviderPayViewModel({ snapshot: SYNTHETIC_PROVIDER_SNAPSHOT, flagOn: true, labels: en });
    const row1 = vm.holdRows.find((h) => h.id === "hd-rn-01")!;
    const row2 = vm.holdRows.find((h) => h.id === "hd-rn-02")!;
    expect(row1.lines).toContain(`${en.classLabel}: ${en.classDispute}`);
    expect(row2.lines).toContain(`${en.classLabel}: ${en.notShown}`);
    expect(row2.lines).toContain(`${en.reasonLabel}: ${en.notShown}`);
    expect(row2.lines.join(" ")).not.toContain(en.classTiming);
    expect(row2.lines.join(" ")).not.toContain(en.reasonWindow);
  });

  it("minor formatting and payout net consistency are exact and reject invalid minor values", () => {
    expect(formatMinorDisplay(120000)).toBe("1,200.00");
    expect(formatMinorDisplay(5)).toBe("0.05");
    expect(formatMinorDisplay(0)).toBe("0.00");
    expect(formatMinorDisplay(123456789)).toBe("1,234,567.89");
    expect(() => formatMinorDisplay(-1)).toThrow();
    expect(() => formatMinorDisplay(1.5)).toThrow();
    const base: UpcomingPayoutRow = { id: "p1", currency: "EGP", amountMinor: 50000, deductionMinor: 12000, netMinor: 38000, scheduledForIso: "2027-01-05T00:00:00.000Z" };
    expect(payoutNetConsistent(base)).toBe(true);
    expect(payoutNetConsistent({ ...base, netMinor: 39000 })).toBe(false);
  });

  it("reasoned draft validation rejects digits-only, short and bad reason codes; idempotency key deterministic", () => {
    expect(validateReasonedDraft({ providerRef: "p", country: "EG", subjectRef: "12345", reasonCode: DISPUTE_REASON_CODES[0] }, DISPUTE_REASON_CODES)).toEqual({ ok: false, errorLabelKey: "errorRef" });
    expect(validateReasonedDraft({ providerRef: "p", country: "EG", subjectRef: "ab", reasonCode: DISPUTE_REASON_CODES[0] }, DISPUTE_REASON_CODES).ok).toBe(false);
    expect(validateReasonedDraft({ providerRef: "p", country: "EG", subjectRef: "po-rn-01", reasonCode: "BAD" }, DISPUTE_REASON_CODES)).toEqual({ ok: false, errorLabelKey: "errorReason" });
    expect(validateReasonedDraft({ providerRef: "p", country: "EG", subjectRef: "po-rn-01", reasonCode: DISPUTE_REASON_CODES[0] }, DISPUTE_REASON_CODES)).toEqual({ ok: true });
    const k1 = buildProviderIdempotencyKey({ providerRef: "prov 1", action: "dispute", subjectRef: "po-1" });
    const k2 = buildProviderIdempotencyKey({ providerRef: "prov 1", action: "dispute", subjectRef: "po-1" });
    expect(k1).toBe(k2);
    expect(k1).toContain("prov%201");
    expect(disputeReasonLabelKey("AMOUNT_MISMATCH")).toBe("optAmountDiff");
    expect(appealReasonLabelKey("TIMING_REVIEW")).toBe("optTimingReview");
  });

  it("attempt runners never call API on invalid draft, propagate ok=false, and return NOT_INTEGRATED on fixture port", async () => {
    const api = stubApi();
    const invalid = await runDisputeAttempt(api, { providerRef: "p", country: "EG", subjectRef: "99999", reasonCode: DISPUTE_REASON_CODES[0] });
    expect(invalid).toEqual({ state: "validation", errorLabelKey: "errorRef" });
    expect(api.submitDispute).not.toHaveBeenCalled();

    const declined = stubApi({ submitDispute: jest.fn(async () => ({ ok: false as const, code: "DECLINED" })) });
    const out = await runDisputeAttempt(declined, { providerRef: "p", country: "EG", subjectRef: "po-rn-01", reasonCode: DISPUTE_REASON_CODES[0] });
    expect(out).toEqual({ state: "done", ok: false, code: "DECLINED" });

    const fx = createFixturePayRecoveryApi();
    const fxOut = await runDisputeAttempt(fx, { providerRef: "prov-rn-syn-01", country: "EG", subjectRef: "po-rn-01", reasonCode: DISPUTE_REASON_CODES[0] });
    expect(fxOut).toEqual({ state: "done", ok: false, code: "NOT_INTEGRATED" });
    const appOut = await runAppealAttempt(fx, { providerRef: "prov-rn-syn-01", country: "EG", subjectRef: "hd-rn-01", reasonCode: "HOLD_REVIEW" });
    expect(appOut).toEqual({ state: "done", ok: false, code: "NOT_INTEGRATED" });
    const dlOut = await runDownloadAttempt(fx, { statementId: "st-rn-01", providerRef: "prov-rn-syn-01" });
    expect(dlOut).toEqual({ state: "done", ok: false, code: "NOT_INTEGRATED" });
  });

  it("model, fixtures, labels and component sources are RN-safe with no DOM kit, HTML tags or hardcoded hex colours", () => {
    const files = [
      path.resolve(__dirname, "../lib/providerPayRecoveryModel.ts"),
      path.resolve(__dirname, "../lib/providerPayFixtures.ts"),
      path.resolve(__dirname, "../lib/providerPayLabels.ts"),
      path.resolve(__dirname, "../components/provider-pay-recovery.tsx"),
      path.resolve(__dirname, "../../app/(tabs)/(more)/provider-pay-recovery.tsx"),
    ];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      expect(src).not.toMatch(/react-dom|@kiorly\/ui-components|<div\b|<table\b/);
      expect(src).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    }
  });
});

describe("PAY-UI-U12 PR 2 ProviderPayRecoveryContent states", () => {
  it("default unintegrated port renders honest NOT_INTEGRATED banner and no balance cards or synthetic amounts", async () => {
    await show({ lang: "en" });
    expect(screen.getByTestId("provider-pay-content")).toBeTruthy();
    expect(screen.getByText(en.notIntegratedBanner)).toBeTruthy();
    expect(screen.getByText(en.gateInactive)).toBeTruthy();
    expect(screen.queryByTestId("provider-bal-EGP")).toBeNull();
    expect(screen.queryByText(/EGP 1,200\.00/)).toBeNull();
  });

  it("synthetic fixture renders balance cards and shows class/reason only on validated hold row", async () => {
    await show({ initialData: SYNTHETIC_PROVIDER_SNAPSHOT, api: createFixturePayRecoveryApi(), lang: "en" });
    expect(screen.getByTestId("provider-bal-EGP")).toBeTruthy();
    expect(screen.getByText(/EGP 1,200\.00/)).toBeTruthy();
    expect(screen.getByText(en.previewBanner)).toBeTruthy();

    const row1 = screen.getByTestId("provider-hold-hd-rn-01");
    const row2 = screen.getByTestId("provider-hold-hd-rn-02");
    expect(within(row1).getByText(`${en.classLabel}: ${en.classDispute}`)).toBeTruthy();
    expect(within(row2).queryByText(`${en.classLabel}: ${en.classTiming}`)).toBeNull();
    expect(within(row2).queryByText(`${en.reasonLabel}: ${en.reasonWindow}`)).toBeNull();
    expect(within(row2).getByText(`${en.classLabel}: ${en.notShown}`)).toBeTruthy();
  });

  it("flag OFF renders only flag-off state even when fixture data is passed", async () => {
    setKuxfFlagSnapshot([{ [PAY_PROVIDER_VIEWS]: false }]);
    await show({ initialData: SYNTHETIC_PROVIDER_SNAPSHOT, api: createFixturePayRecoveryApi(), lang: "en" });
    expect(screen.getByTestId("provider-pay-flag-off")).toBeTruthy();
    expect(screen.getByText(en.flagOffText)).toBeTruthy();
    expect(screen.queryByTestId("submit-dispute")).toBeNull();
    expect(screen.queryByTestId("provider-bal-EGP")).toBeNull();
  });

  it("dispute validation blocks API call; valid ref calls once and reports NOT_INTEGRATED honestly without success", async () => {
    const submitDispute = jest.fn(async (_input: DisputeDraftInput): Promise<PayActionResult> => ({ ok: false, code: NOT_INTEGRATED_CODE }));
    const api = stubApi({ submitDispute });
    await show({ initialData: SYNTHETIC_PROVIDER_SNAPSHOT, api, lang: "en" });

    await fireEvent.press(screen.getByTestId("submit-dispute"));
    expect(await screen.findByText(en.errorRef)).toBeTruthy();
    expect(submitDispute).not.toHaveBeenCalled();
    expect(screen.queryByText(en.actionSuccess)).toBeNull();

    await fireEvent.changeText(screen.getByTestId("dispute-subject-input"), "po-rn-01");
    await fireEvent.press(screen.getByTestId("submit-dispute"));
    expect(await screen.findByText(en.actionNotIntegrated)).toBeTruthy();
    expect(screen.getByText("NOT_INTEGRATED")).toBeTruthy();
    expect(screen.queryByText(en.actionSuccess)).toBeNull();
    await waitFor(() => expect(submitDispute).toHaveBeenCalledTimes(1));
    const arg = submitDispute.mock.calls[0]?.[0];
    expect(typeof arg?.idempotencyKey).toBe("string");
    expect(arg?.subjectRef).toBe("po-rn-01");
  });

  it("rejected action shows generic failure notice and never leaks exception text or claims success", async () => {
    const api = stubApi({ submitDispute: jest.fn(async () => { throw new Error("SENSITIVE-INTERNAL"); }) });
    await show({ initialData: SYNTHETIC_PROVIDER_SNAPSHOT, api, lang: "en" });
    await fireEvent.changeText(screen.getByTestId("dispute-subject-input"), "po-rn-01");
    await fireEvent.press(screen.getByTestId("submit-dispute"));
    expect(await screen.findByText(en.actionFailed)).toBeTruthy();
    expect(screen.queryByText(/SENSITIVE-INTERNAL/)).toBeNull();
    expect(screen.queryByText(en.actionSuccess)).toBeNull();
  });

  it("renders titles in all four supported languages", async () => {
    for (const l of ["en", "ar", "fr", "es"] as const) {
      const dict = PROVIDER_PAY_LABELS[l];
      const r = await show({ lang: l });
      expect(r.getByText(dict.title)).toBeTruthy();
      await r.unmount();
    }
  });
});

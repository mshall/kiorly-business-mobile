import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "@/i18n";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/components/ui";
import { acceptBody, blocking, capturable, credentialState, onboardingAvailable, onboardingEnabled, onboardingErrorKey, progress, qualityHints, sortTasks, taskAction, type ApplicationTask } from "@/modules/onboarding/logic";
import { passportTokenOf } from "@/modules/onboarding/api";
import { markOnline } from "@/offline/network";

jest.mock("@/lib/storage", () => ({ prefs: { get: jest.fn(async () => null), set: jest.fn(async () => {}) }, secureStore: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));
const mockSessions: { current: Record<string, unknown> } = { current: {} };
jest.mock("@/auth/SessionProvider", () => ({ useSessions: () => ({ sessions: mockSessions.current, products: Object.keys(mockSessions.current), isEntitled: () => true }) }));
jest.mock("@react-native-community/netinfo", () => ({ __esModule: true, default: { addEventListener: jest.fn(() => jest.fn()) } }));
const JPEG_B64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2Q==";
const mockPicture = { current: { uri: "file:///doc.jpg", width: 3000, height: 4000, base64: JPEG_B64 } as Record<string, unknown> };
jest.mock("expo-camera", () => {
  const { forwardRef: fr, useImperativeHandle: uih } = jest.requireActual("react");
  return { CameraView: fr((_p: unknown, ref: unknown) => { uih(ref, () => ({ takePictureAsync: async () => mockPicture.current })); return null; }), useCameraPermissions: () => [{ granted: true }, jest.fn()] };
});
let mockParams: Record<string, string> = {}; const mockPush = jest.fn(); const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }), useLocalSearchParams: () => mockParams, Stack: { Screen: () => null } }));

import Onboarding from "../../app/(tabs)/(more)/onboarding/index";
import Capture from "../../app/(tabs)/(more)/onboarding/capture";

const T = (taskKey: string, kind: ApplicationTask["kind"], status: ApplicationTask["status"], extra: Partial<ApplicationTask> = {}): ApplicationTask => ({ taskKey, kind, status, required: true, ...extra });

describe("onboarding logic (OB-31)", () => {
  test("flag: ON by default (founder order 26 Dec 2026); the build variable off/false/0 or a bootstrap false is the kill switch and an explicit false always wins", () => {
    expect(onboardingEnabled(undefined, [undefined, {}])).toBe(true); expect(onboardingEnabled("on", [{}])).toBe(true); expect(onboardingEnabled("", [])).toBe(true);
    expect(onboardingEnabled(undefined, [{ "kiorly.staff_onboarding": true }])).toBe(true); expect(onboardingEnabled("on", [{ "kiorly.staff_onboarding": false }])).toBe(false);
    expect(onboardingEnabled(undefined, [{ "kiorly.staff_onboarding": false }, { "kiorly.staff_onboarding": true }])).toBe(false);
    for (const off of ["off", "false", "0", " OFF "]) expect(onboardingEnabled(off, [{}])).toBe(false);
  });
  test("ON by default still shows nothing without a provider origin (no request, no entry point)", () => {
    expect(onboardingAvailable(undefined)).toBe(false); expect(onboardingAvailable("")).toBe(false);
    expect(onboardingAvailable("https://provider.example.test/api/v1")).toBe(true);
  });
  test("task actions and order: what needs the person first; KYC and payment are not captured on the phone", () => {
    expect(taskAction(T("a", "CREDENTIAL", "REQUIRED"))).toBe("upload"); expect(taskAction(T("a", "DOCUMENT", "REJECTED"))).toBe("redo"); expect(taskAction(T("a", "KYC", "REQUIRED"))).toBe("none");
    expect(taskAction(T("a", "DOCUMENT", "PROCESSING"))).toBe("wait"); expect(taskAction(T("a", "DOCUMENT", "VERIFIED"))).toBe("done"); expect(capturable({ kind: "PAYMENT" })).toBe(false);
    const order = sortTasks([T("done", "DOCUMENT", "VERIFIED"), T("wait", "DOCUMENT", "SUBMITTED"), T("up", "CREDENTIAL", "REQUIRED"), T("redo", "DOCUMENT", "EXPIRED"), T("gone", "DOCUMENT", "SUPERSEDED")]).map((x) => x.taskKey);
    expect(order).toEqual(["redo", "up", "wait", "done"]);
    expect(progress([T("a", "DOCUMENT", "VERIFIED"), T("b", "CREDENTIAL", "REQUIRED"), T("c", "DOCUMENT", "REQUIRED", { required: false })])).toEqual({ done: 1, total: 2, todo: 1 });
  });
  test("credential status: a FIXTURE or SIMULATED verification never reads as verified", () => {
    expect(credentialState([]).state).toBe("none");
    expect(credentialState([T("l", "CREDENTIAL", "VERIFIED", { verificationSource: "HUMAN" })]).state).toBe("verified");
    expect(credentialState([T("l", "CREDENTIAL", "VERIFIED", { verificationSource: "FIXTURE" })]).state).toBe("pending");
    expect(credentialState([T("l", "CREDENTIAL", "VERIFIED", { verificationSource: "HUMAN" }), T("s", "CREDENTIAL", "EXPIRED")]).state).toBe("problem");
    expect(credentialState([T("l", "CREDENTIAL", "REQUIRED")]).state).toBe("action");
  });
  test("quality hints", () => {
    expect(qualityHints({ width: 3000, height: 4000, bytes: 2e6 })).toEqual(["ok"]); expect(qualityHints({ width: 640, height: 480 })).toEqual(["tooSmall"]);
    expect(qualityHints({ width: 4000, height: 1500, bytes: 12e6 })).toEqual(["tooLarge", "rotate"]); expect(blocking(["tooLarge"])).toBe(true); expect(blocking(["tooSmall"])).toBe(false);
  });
  test("invitation accept body and errors", () => {
    const inv = { invitation_id: "i1", org_id: "o", legal_name: "Nile Clinic", role_hint: "doctor", expires_at: "2026-12-10T00:00:00Z" };
    expect(acceptBody(inv, null)).toEqual({}); expect(acceptBody({ ...inv, credential_required: { kind: "PROFESSIONAL_LICENCE" } }, null)).toBeNull();
    expect(acceptBody({ ...inv, credential_required: { kind: "PROFESSIONAL_LICENCE" } }, "ev_1")).toEqual({ credential_evidence_ref: "ev_1" });
    expect(onboardingErrorKey({ status: 410, code: "INVITATION_USED" })).toBe("onboarding.err.INVITATION_USED"); expect(onboardingErrorKey({ status: 0 })).toBe("onboarding.err.OFFLINE"); expect(onboardingErrorKey({ status: 401, code: "X" })).toBe("onboarding.err.SIGN_IN");
  });
  test("the Passport token comes from a Passport session; a Radiology/Dental product token is never sent to Kiorly", () => {
    expect(passportTokenOf({ dental: { auth: "passport", product: "dental", token: "dental-session" } as never })).toBeNull();
    expect(passportTokenOf({ dental: { auth: "passport", product: "dental", token: "dental-session", passportAccessToken: "pp-at" } as never })).toBe("pp-at");
    expect(passportTokenOf({ clinic: { auth: "password", product: "clinic", token: "clinic-jwt" } as never, lab: { auth: "passport", product: "lab", token: "pp-lab" } as never })).toBe("pp-lab");
  });
  test("EN and AR have the same keys", () => {
    const { onboardingStrings } = jest.requireActual("@/i18n/modules/onboarding") as typeof import("@/i18n/modules/onboarding");
    const keys = (o: unknown, p = ""): string[] => Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`])).sort();
    expect(keys(onboardingStrings.ar)).toEqual(keys(onboardingStrings.en));
  });
});

// ------------------------------------------------------------------------------------------------ screens (platform and Passport mocked over fetch)
const wrap = (ui: ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><QueryClientProvider client={qc}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></QueryClientProvider></SafeAreaProvider>);
};
const setLang = (l: string) => act(async () => { await i18n.changeLanguage(l); });
let routes: Record<string, unknown> = {}; let sent: { method: string; url: string; auth: string | null; body: unknown; key: string | null }[] = [];
const APP = { applicationId: "pap_1234", market: "EG", policyPackVersion: "EG-1", verticals: ["CLINIC"], organizationType: "INDEPENDENT_PROFESSIONAL", operatingMode: "KIORLY_STANDALONE", status: "AWAITING_DOCUMENTS", verificationMode: "SIMULATED", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-04T00:00:00Z",
  tasks: [T("professional_licence", "CREDENTIAL", "REQUIRED"), T("tax_card", "DOCUMENT", "VERIFIED", { verificationSource: "HUMAN" }), T("kyc", "KYC", "REQUIRED")] };
const PROVIDER = "https://provider.example.test/api/v1";
beforeEach(() => {
  process.env.EXPO_PUBLIC_PROVIDER_API = PROVIDER;
  mockPush.mockReset(); mockBack.mockReset(); mockParams = {}; sent = [];
  mockSessions.current = { clinic: { product: "clinic", auth: "passport", token: "pp-access", email: "dr@x.test" } };
  routes = { "GET /me/provider-applications": { applications: [APP] }, "GET /me/provider-applications/pap_1234/activation-gates": { gates: [{ gate: "SOFTWARE_SUBSCRIPTION", scope: { level: "ORGANISATION", ref: "o" }, open: true, evaluatedAt: "x" }, { gate: "MARKETPLACE_PARTICIPATION", scope: { level: "ORGANISATION", ref: "o" }, open: false, evaluatedAt: "x" }] }, "GET /api/invitations": { invitations: [] } };
  (global as { fetch: unknown }).fetch = jest.fn(async (url: string, init: { method?: string; headers: Record<string, string>; body?: unknown }) => {
    const path = url.replace(/^https?:\/\/[^/]+(\/api\/v1)?/, ""); const method = init.method ?? "GET"; const k = `${method} ${path}`;
    if (method !== "GET") sent.push({ method, url: path, auth: init.headers.Authorization ?? null, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body ? "form" : undefined, key: init.headers["Idempotency-Key"] ?? null });
    const v = routes[k];
    if (v === undefined) return { ok: false, status: 404, statusText: "Not Found", text: async () => JSON.stringify({ code: "NOT_FOUND", message: "nope" }) };
    if (v && typeof v === "object" && "status" in (v as object) && "fail" in (v as object)) { const f = v as { status: number; fail: unknown }; return { ok: false, status: f.status, statusText: "x", text: async () => JSON.stringify(f.fail) }; }
    return { ok: true, status: 200, text: async () => JSON.stringify(v) };
  });
});
afterEach(async () => { delete process.env.EXPO_PUBLIC_PROVIDER_API; await act(async () => { markOnline(true); }); await setLang("ar"); });

describe("onboarding screens (OB-31)", () => {
  it("shows the application, the credential needed, tasks in order and the gates (EN); sends the Passport token", async () => {
    await setLang("en"); await wrap(<Onboarding />);
    expect(await screen.findByTestId("application-pap_1234")).toBeTruthy();
    expect(screen.getByText("Documents needed")).toBeTruthy(); expect(screen.getByTestId("credential-action")).toBeTruthy(); expect(screen.getByText("Test verification: nothing is activated from these checks.")).toBeTruthy();
    expect(await screen.findByTestId("gates")).toBeTruthy(); expect(screen.getByText("Not yet")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("task-professional_licence"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/onboarding/capture", params: { applicationId: "pap_1234", taskKey: "professional_licence" } });
    expect(((global as unknown as { fetch: jest.Mock }).fetch.mock.calls[0][1] as { headers: Record<string, string> }).headers.Authorization).toBe("Bearer pp-access");
  });
  it("an older platform without the applicant routes says so (AR)", async () => {
    delete routes["GET /me/provider-applications"];
    await setLang("ar"); await wrap(<Onboarding />);
    expect(await screen.findByText("التسجيل من التطبيق غير متاح على هذا الخادم بعد. استخدم الويب حاليًا.")).toBeTruthy();
  });
  it("accepts a plain invitation; one that needs a credential goes to capture first", async () => {
    routes["GET /api/invitations"] = { invitations: [{ invitation_id: "inv1", org_id: "o1", legal_name: "Nile Clinic", role_hint: "doctor", expires_at: "2026-12-11T00:00:00Z" }, { invitation_id: "inv2", org_id: "o2", legal_name: "Delta Care", role_hint: "nurse", expires_at: "2026-12-11T00:00:00Z", credential_required: { kind: "PROFESSIONAL_LICENCE", taskKey: "professional_licence" } }] };
    routes["POST /api/invitations/inv1/accept"] = { org_id: "o1", role_hint: "doctor", membership_id: "m1" };
    await setLang("en"); await wrap(<Onboarding />);
    expect(await screen.findByTestId("invite-cred-inv2")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("accept-inv1"));
    await waitFor(() => expect(sent).toEqual([{ method: "POST", url: "/api/invitations/inv1/accept", auth: "Bearer pp-access", body: {}, key: null }]));
    await fireEvent.press(screen.getByTestId("accept-inv2"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/onboarding/capture", params: { applicationId: "pap_1234", taskKey: "professional_licence", invitationId: "inv2" } });
  });
  it("captures, shows quality hints, uploads to the application, attaches the evidence, then accepts the invitation", async () => {
    mockParams = { applicationId: "pap_1234", taskKey: "professional_licence", invitationId: "inv2" };
    routes["POST /me/provider-applications/pap_1234/documents"] = { evidenceRef: "obj_ev_77" }; routes["POST /me/provider-applications/pap_1234/tasks/professional_licence/evidence"] = APP; routes["POST /api/invitations/inv2/accept"] = { org_id: "o2" };
    await setLang("en"); await wrap(<Capture />);
    mockPicture.current = { uri: "file:///doc.jpg", width: 640, height: 480, base64: JPEG_B64 };
    await fireEvent.press(await screen.findByTestId("capture-take"));
    expect(await screen.findByTestId("hint-tooSmall")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("capture-retake")); mockPicture.current = { uri: "file:///doc.jpg", width: 3000, height: 4000, base64: JPEG_B64 };
    await fireEvent.press(await screen.findByTestId("capture-take")); expect(await screen.findByTestId("hint-ok")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("capture-upload"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(sent.map((s) => [s.url, s.body])).toEqual([["/me/provider-applications/pap_1234/documents", { taskKey: "professional_licence", fileName: "document.jpg", mimeType: "image/jpeg", contentBase64: JPEG_B64 }], ["/me/provider-applications/pap_1234/tasks/professional_licence/evidence", { evidenceRef: "obj_ev_77" }], ["/api/invitations/inv2/accept", { credential_evidence_ref: "obj_ev_77" }]]);
    expect(sent[0].key).toMatch(/^kw-doc-/); expect(sent[1].key).toMatch(/^kw-ev-/);
  });
  it("a closed task is worded and nothing else is sent", async () => {
    mockParams = { applicationId: "pap_1234", taskKey: "professional_licence" };
    routes["POST /me/provider-applications/pap_1234/documents"] = { evidenceRef: "obj_ev_1" }; routes["POST /me/provider-applications/pap_1234/tasks/professional_licence/evidence"] = { status: 409, fail: { code: "TASK_CLOSED", message: "closed" } };
    await setLang("en"); await wrap(<Capture />);
    await fireEvent.press(await screen.findByTestId("capture-take")); await fireEvent.press(await screen.findByTestId("capture-upload"));
    expect(await screen.findByText("This step no longer accepts documents.")).toBeTruthy(); expect(sent).toHaveLength(2); expect(mockBack).not.toHaveBeenCalled();
  });
  it("a photo over 5 MB is blocked on the phone: the hint shows and nothing is sent", async () => {
    mockParams = { applicationId: "pap_1234", taskKey: "professional_licence" };
    mockPicture.current = { uri: "file:///big.jpg", width: 4000, height: 3000, base64: Buffer.alloc(5 * 1024 * 1024 + 3, 1).toString("base64") };
    await setLang("en"); await wrap(<Capture />);
    await fireEvent.press(await screen.findByTestId("capture-take"));
    expect(await screen.findByTestId("hint-tooLarge")).toBeTruthy(); expect(screen.getByText("The photo is over 5 MB. Retake it.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("capture-upload"));
    expect(sent).toEqual([]); expect(mockBack).not.toHaveBeenCalled();
  });
  it("offline: the banner shows, the send button is off, nothing is sent, the photo is kept, and it works once the connection is back", async () => {
    mockParams = { applicationId: "pap_1234", taskKey: "professional_licence" };
    routes["POST /me/provider-applications/pap_1234/documents"] = { evidenceRef: "obj_ev_5" }; routes["POST /me/provider-applications/pap_1234/tasks/professional_licence/evidence"] = APP;
    mockPicture.current = { uri: "file:///doc.jpg", width: 3000, height: 4000, base64: JPEG_B64 };
    await setLang("en"); await wrap(<Capture />);
    await fireEvent.press(await screen.findByTestId("capture-take")); expect(await screen.findByTestId("hint-ok")).toBeTruthy();
    await act(async () => { markOnline(false); });
    await fireEvent.press(screen.getByTestId("capture-upload"));
    expect(await screen.findByText("Sending documents needs a connection.")).toBeTruthy(); expect(sent).toEqual([]); expect(screen.getByTestId("capture-preview")).toBeTruthy();
    await act(async () => { markOnline(true); });
    await fireEvent.press(screen.getByTestId("capture-upload"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled()); expect(sent.map((x) => x.url)).toEqual(["/me/provider-applications/pap_1234/documents", "/me/provider-applications/pap_1234/tasks/professional_licence/evidence"]);
  });
  it("an unknown, foreign or closed application is worded the same way on the capture screen", async () => {
    mockParams = { applicationId: "pap_other", taskKey: "professional_licence" };
    routes["POST /me/provider-applications/pap_other/documents"] = { status: 404, fail: { code: "APPLICATION_NOT_FOUND", message: "Provider application not found" } };
    await setLang("en"); await wrap(<Capture />);
    await fireEvent.press(await screen.findByTestId("capture-take")); await fireEvent.press(await screen.findByTestId("capture-upload"));
    expect(await screen.findByText("This application is not available.")).toBeTruthy(); expect(sent).toHaveLength(1);
  });
  it("with no provider origin the screen says it is not available and requests nothing", async () => {
    delete process.env.EXPO_PUBLIC_PROVIDER_API; process.env.EXPO_PUBLIC_PLATFORM_API = "https://market.example.test/api/v1";
    await setLang("en"); await wrap(<Onboarding />);
    expect(await screen.findByTestId("onboarding-apps-error")).toBeTruthy();
    expect((global as unknown as { fetch: jest.Mock }).fetch).not.toHaveBeenCalled(); delete process.env.EXPO_PUBLIC_PLATFORM_API;
  });
});

import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "@/i18n";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/components/ui";
import { __resetPlatformForTests } from "@/workspace/platform";
import { __resetWorkspaceForTests } from "@/workspace/hooks";
import { TWIN_FIELDS } from "@/modules/pro/logic";
import Agency from "../../../app/(tabs)/(more)/agency/[id]";
import Actions from "../../../app/(tabs)/(more)/agency/actions/[id]";
import Driver from "../../../app/(tabs)/(more)/agency/driver/[id]";
import Twin from "../../../app/(tabs)/(more)/agency/twin/[id]";
import Facility from "../../../app/(tabs)/(more)/facility/[ref]";
import Workspaces from "../../../app/(tabs)/(more)/workspaces";

const mockPush = jest.fn();
const mockParams: { current: Record<string, string> } = { current: { id: "a1", ref: "f1" } };
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }), useLocalSearchParams: () => mockParams.current, Stack: { Screen: () => null } }));
const mockSessions: { ready: boolean; products: string[]; sessions: Record<string, unknown>; passportToken: (p: string) => string | null } = {
  ready: true, products: ["clinic"], sessions: {}, passportToken: () => "token",
};
jest.mock("@/auth/SessionProvider", () => ({ useSessions: () => mockSessions }));

type RouteVal = [number, unknown] | "TIMEOUT";
const routes: Record<string, RouteVal> = {};
const calls: Array<{ method: string; path: string; body?: unknown }> = [];

const OWNER_AGENCY = { id: "a1", nameEn: "Travel A", nameAr: "سفر", status: "APPROVED", myRole: "OWNER" };
const TASK = { id: "t1", kind: "AIRPORT", pickup: "CAI T3", dropoff: "Hotel", startsAt: "2027-01-02T09:00:00.000Z", passengers: 2, flightRef: null, status: "ASSIGNED", traveller: "Synthetic Guest" };
const ACTION = { id: "x1", ruleId: "CASE_STALLED", category: "operational", severity: "P2", evidence: ["case:c1"], recommendation: "Contact patient", status: "DETECTED", measuredOutcome: null };
const FACILITY = { facility: { nameEn: "Hospital A", nameAr: "مستشفى", status: "VERIFIED", licenceValidTo: null }, branches: [], practitioners: [{ affiliationId: "p1", nameEn: "Dr Synthetic", nameAr: "د. تجريبي", specialty: null, status: "ACTIVE" }], upcoming: [], exceptions: [] };
const TWIN_RESULT = { currency: "EGP", contributionDeltaMinor: 0, baseline: { servedCases: 1, unservedCases: 0, revenueMinor: 1000, contributionMinor: 500 }, scenario: { servedCases: 1, unservedCases: 0, revenueMinor: 1000, contributionMinor: 500 } };

beforeEach(async () => {
  __resetPlatformForTests(); __resetWorkspaceForTests(); mockPush.mockReset(); calls.length = 0;
  for (const k of Object.keys(routes)) delete routes[k];
  mockSessions.ready = true; mockSessions.products = ["clinic"]; mockSessions.sessions = {};
  mockParams.current = { id: "a1", ref: "f1" };
  global.fetch = jest.fn(async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace(/^.*\/api\/v1/, "").split("?")[0];
    calls.push({ method: init.method, path, body: init.body ? JSON.parse(init.body) : undefined });
    const r: RouteVal = routes[`${init.method} ${path}`] ?? [404, { code: "NOT_FOUND" }];
    if (r === "TIMEOUT") throw Object.assign(new Error("Marketplace request timed out"), { name: "AbortError" });
    const [status, body] = r;
    return { ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) };
  }) as never;
  await act(async () => { await i18n.changeLanguage("en"); });
});

const wrap = (ui: ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } })}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></QueryClientProvider>
  </SafeAreaProvider>);

type NodeLike = { props?: { refreshControl?: { props?: { onRefresh?: () => Promise<void> | void } } }; children?: unknown[] };
function findRefreshControl(n: NodeLike): { props?: { onRefresh?: () => Promise<void> | void } } | null {
  if (n && typeof n.props?.refreshControl?.props?.onRefresh === "function") return n.props.refreshControl;
  for (const c of n?.children ?? []) {
    const kids = Array.isArray(c) ? c : [c];
    for (const k of kids) {
      if (k && typeof k === "object") { const hit = findRefreshControl(k as NodeLike); if (hit) return hit; }
    }
  }
  return null;
}
type Rendered = Awaited<ReturnType<typeof wrap>>;
async function pullRefresh(view: Rendered) {
  const rc = findRefreshControl(view.toJSON() as unknown as NodeLike);
  expect(rc).not.toBeNull();
  await act(async () => { await rc!.props!.onRefresh!(); });
}
const pressRetry = async () => { await fireEvent.press(screen.getByText(i18n.t("states.retry"))); };
const getCount = (p: string) => calls.filter((c) => c.method === "GET" && c.path === p).length;
const postCount = (p: string) => { const bare = p.replace(/^POST\s+/, ""); return calls.filter((c) => c.method === "POST" && c.path === bare).length; };

describe("Agency screen with Marketplace handles unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("primary /medical-travel/agencies %s shows neutral error state and Retry recovers", async (_label, mode) => {
    const route = "GET /medical-travel/agencies";
    routes[route] = mode as RouteVal;
    await wrap(<Agency />);
    await screen.findByTestId("error-state");
    expect(screen.queryByTestId("agency-actions")).toBeNull();
    routes[route] = [200, [OWNER_AGENCY]];
    const before = getCount("/medical-travel/agencies");
    await pressRetry();
    await screen.findByTestId("agency-actions");
    expect(getCount("/medical-travel/agencies")).toBeGreaterThan(before);
  });

  it("empty snapshot [] renders neutral state and pull-to-refresh recovers core screen", async () => {
    routes["GET /medical-travel/agencies"] = [200, []];
    const view = await wrap(<Agency />);
    await screen.findByText(i18n.t("states.forbiddenBody"));
    routes["GET /medical-travel/agencies"] = [200, [OWNER_AGENCY]];
    await pullRefresh(view);
    await screen.findByTestId("agency-actions");
  });

  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("secondary revenue-assurance command-center %s leaves agency core navigation rows working", async (_label, mode) => {
    routes["GET /medical-travel/agencies"] = [200, [OWNER_AGENCY]];
    routes["GET /revenue-assurance/agency/a1/command-center"] = mode as RouteVal;
    routes["GET /medical-travel/agencies/a1/trips"] = [200, []];
    await wrap(<Agency />);
    await screen.findByTestId("agency-actions");
    expect(screen.getByTestId("agency-twin")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("agency-actions"));
    expect(mockPush).toHaveBeenCalledWith("/agency/actions/a1");
  });
});

describe("Action Center with revenue-assurance handle unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("GET actions %s -> error state and retry recovers action rows", async (_label, mode) => {
    const route = "GET /revenue-assurance/agency/a1/actions";
    routes[route] = mode as RouteVal;
    await wrap(<Actions />);
    await screen.findByTestId("error-state");
    routes[route] = [200, [ACTION]];
    await pressRetry();
    await screen.findByTestId("action-x1");
  });

  it("empty snapshot [] keeps actions-refresh usable across failing and recovered handle calls", async () => {
    routes["GET /revenue-assurance/agency/a1/actions"] = [200, []];
    routes["POST /revenue-assurance/agency/a1/actions/refresh"] = "TIMEOUT";
    await wrap(<Actions />);
    await screen.findByText(i18n.t("pro.noActions"));
    await fireEvent.press(screen.getByTestId("actions-refresh"));
    await waitFor(() => expect(postCount("/revenue-assurance/agency/a1/actions/refresh")).toBe(1));
    await waitFor(() => expect(screen.getByTestId("actions-refresh").props.accessibilityState.disabled).toBe(false));
    routes["POST /revenue-assurance/agency/a1/actions/refresh"] = [201, { refreshed: true }];
    await fireEvent.press(screen.getByTestId("actions-refresh"));
    await waitFor(() => expect(screen.getByTestId("actions-refresh").props.accessibilityState.disabled).toBe(false));
    expect(postCount("/revenue-assurance/agency/a1/actions/refresh")).toBe(2);
  });

  it("action transition POST failure does not strand the button or hide the row; retry sends correct body", async () => {
    const postRoute = "POST /revenue-assurance/agency/a1/actions/x1/transition";
    routes["GET /revenue-assurance/agency/a1/actions"] = [200, [ACTION]];
    routes[postRoute] = [404, { code: "NOT_FOUND" }];
    await wrap(<Actions />);
    await screen.findByTestId("move-x1-UNDER_REVIEW");
    await fireEvent.press(screen.getByTestId("move-x1-UNDER_REVIEW"));
    await waitFor(() => expect(postCount(postRoute)).toBe(1));
    await waitFor(() => expect(screen.getByTestId("move-x1-UNDER_REVIEW").props.accessibilityState.disabled).toBe(false));
    routes[postRoute] = [201, {}];
    await fireEvent.press(screen.getByTestId("move-x1-UNDER_REVIEW"));
    await waitFor(() => expect(postCount(postRoute)).toBe(2));
    expect(calls.filter((c) => c.path.endsWith("/transition")).pop()?.body).toEqual({ to: "UNDER_REVIEW" });
    expect(screen.getByTestId("action-x1")).toBeTruthy();
  });
});

describe("Driver screen with medical-travel handle unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("GET my-tasks %s -> error state and retry recovers transfers", async (_label, mode) => {
    const route = "GET /medical-travel/agencies/a1/my-tasks";
    routes[route] = mode as RouteVal;
    await wrap(<Driver />);
    await screen.findByTestId("error-state");
    routes[route] = [200, [TASK]];
    await pressRetry();
    await screen.findByTestId("transfer-t1");
  });

  it("empty snapshot [] renders neutral no-transfers state and pull-to-refresh recovers", async () => {
    routes["GET /medical-travel/agencies/a1/my-tasks"] = [200, []];
    const view = await wrap(<Driver />);
    await screen.findByText(i18n.t("pro.noTransfers"));
    routes["GET /medical-travel/agencies/a1/my-tasks"] = [200, [TASK]];
    await pullRefresh(view);
    await screen.findByTestId("transfer-t1");
  });

  it("step POST failure (timeout then 404) keeps driver step action retryable", async () => {
    const postRoute = "POST /medical-travel/agencies/a1/my-tasks/t1";
    routes["GET /medical-travel/agencies/a1/my-tasks"] = [200, [TASK]];
    routes[postRoute] = "TIMEOUT";
    await wrap(<Driver />);
    await screen.findByTestId("step-t1");
    await fireEvent.press(screen.getByTestId("step-t1"));
    await waitFor(() => expect(postCount(postRoute)).toBe(1));
    await waitFor(() => expect(screen.getByTestId("step-t1").props.accessibilityState.disabled).toBe(false));
    routes[postRoute] = [404, { code: "NOT_FOUND" }];
    await fireEvent.press(screen.getByTestId("step-t1"));
    await waitFor(() => expect(postCount(postRoute)).toBe(2));
    await waitFor(() => expect(screen.getByTestId("step-t1").props.accessibilityState.disabled).toBe(false));
    expect(screen.getByTestId("transfer-t1")).toBeTruthy();
  });
});

describe("Business Twin with revenue-assurance write handle unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("twin POST %s keeps form inputs and Run button usable for a later successful run", async (_label, mode) => {
    const postRoute = "POST /revenue-assurance/agency/a1/twin";
    routes[postRoute] = mode as RouteVal;
    await wrap(<Twin />);
    await screen.findByTestId("twin-run");
    for (const k of TWIN_FIELDS) await fireEvent.changeText(screen.getByTestId(`twin-${k}`), "10");
    await fireEvent.press(screen.getByTestId("twin-run"));
    await waitFor(() => expect(postCount(postRoute)).toBe(1));
    await waitFor(() => expect(screen.getByTestId("twin-run").props.accessibilityState.disabled).toBe(false));
    expect(screen.getByTestId("twin-casesPerMonth").props.value).toBe("10");
    routes[postRoute] = [201, TWIN_RESULT];
    await fireEvent.press(screen.getByTestId("twin-run"));
    await screen.findAllByText(i18n.t("pro.baseline"));
    expect(postCount(postRoute)).toBe(2);
  });

  it("Marketplace absent / not connected renders neutral connect state and connect button navigates to sign-in", async () => {
    mockSessions.products = [];
    await wrap(<Twin />);
    await screen.findByTestId("platform-connect");
    await fireEvent.press(screen.getByTestId("platform-connect"));
    expect(mockPush).toHaveBeenCalledWith("/sign-in");
    expect(postCount("/revenue-assurance/agency/a1/twin")).toBe(0);
  });
});

describe("Facility screen with surgical-care Marketplace handle unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]]])("surgical-care cases %s leaves Business facility content and pull-refresh working", async (_label, mode) => {
    routes["GET /professional/organizations/f1"] = [200, FACILITY];
    routes["GET /professional/organizations/f1/finance"] = [200, { totals: [] }];
    routes["GET /surgical-care/partners/hospital/f1/cases"] = mode as RouteVal;
    const view = await wrap(<Facility />);
    await screen.findByText("Dr Synthetic");
    expect(screen.queryByTestId("error-state")).toBeNull();
    const before = getCount("/professional/organizations/f1");
    await pullRefresh(view);
    expect(getCount("/professional/organizations/f1")).toBeGreaterThan(before);
  });

  it("surgical-care cases empty snapshot renders neutral section and keeps Business practitioners visible", async () => {
    routes["GET /professional/organizations/f1"] = [200, FACILITY];
    routes["GET /professional/organizations/f1/finance"] = [200, { totals: [] }];
    routes["GET /surgical-care/partners/hospital/f1/cases"] = [200, { cases: [] }];
    await wrap(<Facility />);
    await screen.findByText(i18n.t("pro.noCases"));
    expect(screen.getByText("Dr Synthetic")).toBeTruthy();
  });
});

describe("Workspaces switcher with optional Marketplace agency handle unavailable (W592-K5)", () => {
  it.each([["timeout-abort", "TIMEOUT" as const], ["404", [404, { code: "NOT_FOUND" }] as [number, unknown]], ["empty []", [200, []] as [number, unknown]]])("Marketplace agencies %s still lists and switches to Business workspace", async (_label, mode) => {
    mockSessions.sessions = { clinic: { bootstrap: { org: { name: "Clinic One", nameAr: "عيادة" }, user: { role: "OWNER" } } } };
    routes["GET /professional/me/roles"] = [200, { roles: [] }];
    routes["GET /professional/organizations"] = [200, { organizations: [] }];
    routes["GET /medical-travel/agencies"] = mode as RouteVal;
    await wrap(<Workspaces />);
    await screen.findByTestId("ws-product:clinic");
    expect(screen.getByTestId("ws-add-business")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("ws-product:clinic"));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/work");
  });
});

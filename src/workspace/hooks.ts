import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ApiError } from "@/api/errors";
import { useSessions } from "@/auth/SessionProvider";
import { prefs } from "@/lib/storage";
import { PLATFORM_API, lendProductToken, loadPlatformGrant, platform, platformState, platformVersion, subscribePlatform } from "./platform";
import { buildWorkspaces, type AgencyRow, type OrgList, type RoleRow, type Workspace } from "./workspaces";

const ACTIVE_KEY = "kw-active-workspace";
let activeId: string | null = null;
let activeLoaded = false;
const activeListeners = new Set<() => void>();
const setActiveId = (id: string | null) => { activeId = id; activeListeners.forEach((l) => l()); };
export const __resetWorkspaceForTests = () => { activeId = null; activeLoaded = false; activeListeners.clear(); };

/** Platform connection: an own Passport grant, or the token of a product session that signed in with Passport. */
export function usePlatformConnection() {
  useSyncExternalStore(subscribePlatform, platformVersion, platformVersion);
  const { ready, products, passportToken } = useSessions();
  const lender = products.find((p) => !!passportToken(p));
  useEffect(() => { void loadPlatformGrant(); }, []);
  useEffect(() => { lendProductToken(lender ? { product: lender, token: () => passportToken(lender) } : null); }, [lender, passportToken]);
  const s = platformState();
  return { ready: ready && s.loaded, connected: s.available, ownGrant: s.grant };
}

/** A platform read. The key carries the active workspace, so a late answer from the previous one can never be shown after a switch. */
export function usePlatformRead<T>(path: string, enabled = true): UseQueryResult<T, ApiError> {
  const { connected } = usePlatformConnection();
  const ws = useActiveId();
  return useQuery<T, ApiError>({ queryKey: ["platform", ws, path], enabled: enabled && connected, retry: false, gcTime: 0, queryFn: () => platform<T>("GET", path) });
}

export function usePlatformWrite<B = unknown, T = unknown>(method: "POST" | "PUT" | "DELETE", path: (body: B) => string, send: (body: B) => unknown = (b) => b) {
  const qc = useQueryClient();
  return useMutation<T, ApiError, B>({ mutationFn: (b) => platform<T>(method, path(b), method === "DELETE" ? undefined : send(b)), onSuccess: () => void qc.invalidateQueries({ queryKey: ["platform"] }) });
}

function useActiveId() {
  const id = useSyncExternalStore((l) => { activeListeners.add(l); return () => { activeListeners.delete(l); }; }, () => activeId, () => activeId);
  useEffect(() => {
    if (activeLoaded) return;
    activeLoaded = true;
    void prefs.get(ACTIVE_KEY).then((v) => { if (v && !activeId) setActiveId(v); });
  }, []);
  return id;
}

/** Everything this person can switch between. Choosing one grants nothing: every request is authorised by its own backend. */
export function useWorkspaces() {
  const { sessions, products } = useSessions();
  const { connected } = usePlatformConnection();
  const qc = useQueryClient();
  const roles = usePlatformRead<{ roles: RoleRow[] }>("/professional/me/roles");
  const orgs = usePlatformRead<OrgList>("/professional/organizations");
  // Marketplace-owned and optional: with no Marketplace origin it is not asked at all and never blocks workspace discovery.
  const agencies = usePlatformRead<AgencyRow[]>("/medical-travel/agencies", !!PLATFORM_API);
  const list = useMemo(() => buildWorkspaces({ products, sessions, roles: roles.data?.roles, orgs: orgs.data, agencies: agencies.data }), [products, sessions, roles.data, orgs.data, agencies.data]);
  const id = useActiveId();
  const active: Workspace | null = list.find((w) => w.id === id) ?? list[0] ?? null;
  const select = useCallback((next: string) => {
    // partition on switch: drop every platform answer and anything still in flight
    void qc.cancelQueries({ queryKey: ["platform"] });
    qc.removeQueries({ queryKey: ["platform"] });
    setActiveId(next);
    void prefs.set(ACTIVE_KEY, next);
  }, [qc]);
  const loading = connected && (roles.isLoading || orgs.isLoading || agencies.isLoading);
  return { list, active, select, loading };
}

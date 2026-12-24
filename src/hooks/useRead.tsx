import { useCallback, useEffect, useState } from "react";
import { RefreshControl } from "react-native";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { request, type ReqOpts } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Product } from "@/api/products";
import { cacheKey, readCache, writeCache } from "@/offline/readCache";
import { markOnline } from "@/offline/network";
import { useTheme } from "@/theme";
import * as queue from "@/offline/queue";

export type ReadResult<T> = UseQueryResult<T, ApiError> & { fromCache: boolean; cachedAt: string | null };

/** Offline-first read: network first, fall back to the last saved copy when the device is offline (stale shown with `fromCache`). */
export function useRead<T = unknown>(product: Product, path: string, opts: { query?: ReqOpts["query"]; enabled?: boolean; refetchInterval?: number; staleTime?: number } = {}): ReadResult<T> {
  const [meta, setMeta] = useState<{ fromCache: boolean; cachedAt: string | null }>({ fromCache: false, cachedAt: null });
  const q = useQuery<T, ApiError>({
    queryKey: [product, path, opts.query ?? {}],
    enabled: opts.enabled ?? true,
    refetchInterval: opts.refetchInterval,
    staleTime: opts.staleTime,
    queryFn: async () => {
      const k = cacheKey(product, path, opts.query);
      try {
        const data = await request<T>(product, "GET", path, { query: opts.query });
        markOnline(true);
        setMeta({ fromCache: false, cachedAt: null });
        void writeCache(k, data);
        return data;
      } catch (e) {
        if (e instanceof ApiError && e.isNetwork) {
          markOnline(false);
          const c = await readCache<T>(k);
          if (c) { setMeta({ fromCache: true, cachedAt: c.at }); return c.data; }
        }
        throw e;
      }
    },
  });
  return Object.assign(q, meta) as ReadResult<T>;
}

/** Pull-to-refresh control bound to a query. */
export function usePullRefresh(q: { refetch: () => Promise<unknown>; isRefetching?: boolean }, extra?: () => Promise<unknown>) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const onRefresh = useCallback(async () => { setBusy(true); try { await Promise.all([q.refetch(), extra?.()]); } finally { setBusy(false); } }, [q, extra]);
  return <RefreshControl refreshing={busy} onRefresh={onRefresh} tintColor={colors.inkText} colors={[colors.inkText]} />;
}

export function useSyncStatus() {
  const [s, setS] = useState(queue.snapshot());
  useEffect(() => { void queue.loadQueue().then(() => setS(queue.snapshot())); return queue.subscribe(() => setS(queue.snapshot())); }, []);
  return s;
}
export function useQueue() {
  const [ops, setOps] = useState<queue.QueuedOp[]>(queue.visibleQueue());
  useEffect(() => { void queue.loadQueue().then(() => setOps([...queue.visibleQueue()])); return queue.subscribe(() => setOps([...queue.visibleQueue()])); }, []);
  return ops;
}

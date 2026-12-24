import type { ReactNode } from "react";
import { RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { UseQueryResult } from "@tanstack/react-query";
import { ApiError } from "@/api/errors";
import { Button, Screen } from "@/components/ui";
import { EmptyState, ErrorState, LoadingState, UnavailableState } from "@/components/states";
import { useTheme } from "@/theme";
import { usePlatformConnection } from "./hooks";
import { WORKSPACE_API_CONFIGURED } from "./platform";
import { humanise } from "./format";

/** `t` for an API enum: the translation when it exists, else a readable form of the code (never a raw key). */
export function useLabel() {
  const { t, i18n } = useTranslation();
  return (group: string, code: string | null | undefined) => (code ? (i18n.exists(`pro.${group}.${code}`) ? t(`pro.${group}.${code}`) : humanise(code)) : "—");
}

/** Says why a platform screen has nothing to show: not connected, flag off, no access, or not linked. Never invents content. */
export function PlatformState({ q }: { q: Pick<UseQueryResult<unknown, ApiError>, "data" | "isError" | "error" | "refetch"> }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { ready, connected } = usePlatformConnection();
  if (!WORKSPACE_API_CONFIGURED) return <EmptyState icon="shield" title={t("ws.connectTitle")} hint={t("ws.platformUnavailable")} />;
  if (!ready) return <LoadingState />;
  if (!connected) return <EmptyState icon="shield" title={t("ws.connectTitle")} hint={t("ws.connectBody")} action={<Button title={t("ws.connect")} onPress={() => router.push("/sign-in" as never)} testID="platform-connect" />} />;
  const e = q.error;
  if (q.isError && e) {
    if (e.status === 404 && e.code === "PRACTITIONER_NOT_LINKED") return <EmptyState icon="users" title={t("ws.notLinkedTitle")} hint={t("ws.notLinkedBody")} />;
    if (e.code === "FEATURE_DISABLED") return <UnavailableState featureKey={e.featureKey} scope={e.details?.scope as string | undefined} />;
    return <ErrorState error={e} onRetry={() => void q.refetch()} />;
  }
  return <LoadingState />;
}

/** Screen bound to one platform read: pull to refresh, and the honest state when there is no data. */
export function PlatformScreen<T>({ q, title, testID, children }: { q: UseQueryResult<T, ApiError>; title?: string; testID: string; children: (data: T) => ReactNode }) {
  const { colors } = useTheme();
  const show = q.data !== undefined && !q.isError;
  return (
    <Screen title={title} testID={testID} style={{ gap: 10 }} refresh={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.inkText} />}>
      {show ? children(q.data as T) : <PlatformState q={q} />}
    </Screen>
  );
}

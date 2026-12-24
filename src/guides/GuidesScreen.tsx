import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { guideBlockFor, inlineSegments, isGuideUnreviewed, isRtlGuideLocale, safeDeepLink, type Guide, type GuideLocale } from "@kiorly/ui-components/guides";
import { useTheme } from "@/theme";
import { Badge, Button, Card, Field, Row, Screen, T } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { EmptyState } from "@/components/states";
import { guideLocaleOf, visibleGuides } from "./kfb-guides";

/** `**bold**` markers become bold text runs; no HTML, no markup is ever interpreted. */
function Rich({ text, variant = "body", muted }: { text: string; variant?: "body" | "small"; muted?: boolean }) {
  return <T variant={variant} muted={muted}>{inlineSegments(text).map((s, i) => (s.bold ? <T key={i} variant={variant} weight="semibold" muted={muted}>{s.text}</T> : s.text))}</T>;
}

function GuideCard({ guide, locale, open, onToggle, onOpenLink }: { guide: Guide; locale: GuideLocale; open: boolean; onToggle: () => void; onOpenLink: (to: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const picked = guideBlockFor(guide, locale);
  if (!picked) return null;
  const { block, usedLocale } = picked;
  const link = safeDeepLink(guide.deepLink);
  const dir = isRtlGuideLocale(usedLocale) ? "rtl" : "ltr";
  return (
    <Card testID={`guide-${guide.guideId}`} style={{ gap: 10 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${block.title}. ${open ? t("kg.hide") : t("kg.show")}`} testID={`guide-toggle-${guide.guideId}`}>
        <Row gap={10} style={{ alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 6 }}>
            <T weight="semibold" style={{ writingDirection: dir }}>{block.title}</T>
            <Row gap={6} style={{ flexWrap: "wrap" }}>
              {isGuideUnreviewed(block) ? <Badge tone="warning" label={t("kg.draft")} testID={`guide-draft-${guide.guideId}`} /> : null}
              {usedLocale !== locale ? <Badge tone="ocean" label={t("kg.fallback")} testID={`guide-fallback-${guide.guideId}`} /> : null}
            </Row>
          </View>
          <View style={{ transform: [{ scaleX: isRtlGuideLocale(locale) && !open ? -1 : 1 }] }}><Icon name={open ? "chevronDown" : "chevron"} color={colors.inkText} /></View>
        </Row>
      </Pressable>
      {open ? (
        <View style={{ gap: 10 }} testID={`guide-steps-${guide.guideId}`}>
          {block.steps.map((s, i) => (
            <Row key={s.id} gap={10} style={{ alignItems: "flex-start" }} accessible accessibilityLabel={`${t("kg.step", { n: i + 1 })}`}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", marginTop: 1 }}><T variant="caption" weight="semibold" color={colors.ground} forceLatin>{i + 1}</T></View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ alignItems: "flex-start" }}><Rich text={s.text} /></View>
                {s.when ? <View><T variant="caption" muted>{t("kg.appliesWhen")}</T><Rich text={s.when} variant="small" muted /></View> : null}
              </View>
            </Row>
          ))}
          {link ? <Button small variant="secondary" icon="link" title={t("kg.open")} onPress={() => onOpenLink(link)} testID={`guide-open-${guide.guideId}`} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

/** In-app guide viewer: search, collapsible guide list, numbered steps with bold runs, draft and fallback badges. The React DOM `GuideViewer` of the shared library cannot render in React Native, so this screen uses its framework-free model. */
export default function GuidesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = guideLocaleOf(i18n.language);
  const rtl = isRtlGuideLocale(locale);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useMemo(() => visibleGuides(q, locale), [q, locale]);
  return (
    <Screen testID="guides">
      <Stack.Screen options={{ title: t("kg.title") }} />
      <View style={{ direction: rtl ? "rtl" : "ltr", gap: 12 }}>
        <Field value={q} onChangeText={setQ} placeholder={t("kg.search")} accessibilityLabel={t("kg.search")} autoCapitalize="none" autoCorrect={false} returnKeyType="search" testID="guides-search" />
        <T variant="caption" muted testID="guides-count">{t("kg.count", { count: list.length })}</T>
        {list.length ? list.map((g) => (
          <GuideCard key={g.guideId} guide={g} locale={locale} open={openId === g.guideId} onToggle={() => setOpenId(openId === g.guideId ? null : g.guideId)} onOpenLink={(to) => router.push(to as never)} />
        )) : <EmptyState icon="search" title={t("kg.empty")} />}
      </View>
    </Screen>
  );
}

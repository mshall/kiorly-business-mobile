import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { Badge, Banner, Button, Card, Chip, Field, Row, Stack, T } from "@/components/ui";
import { space } from "@/theme";
import { isKuxfOn, isSmartFormsOn, PAY_PROVIDER_VIEWS, KUXF_ACCESSIBILITY, KUXF_ADAPTIVE_LAYOUT } from "@/lib/kuxfFlags";
import { composeA11yLabel, numberOfLinesProps, recoveryBalanceGrid } from "@/lib/kuxfScreenAdoption";
import { providerPayLabels as labelsFor } from "@/lib/providerPayLabels";
import type { LabelKey } from "@/lib/providerPayRecoveryModel";
import { createNotIntegratedPayRecoveryApi, UNINTEGRATED_EMPTY_SNAPSHOT } from "@/lib/providerPayFixtures";
import {
  APPEAL_REASON_CODES, DISPUTE_REASON_CODES, appealReasonLabelKey, buildProviderPayViewModel, disputeReasonLabelKey,
  runAppealAttempt, runDisputeAttempt, runDownloadAttempt, smartFormFieldState, type AttemptOutcome, type PayRecoveryApi,
  type ProviderFinanceSnapshot,
} from "@/lib/providerPayRecoveryModel";

export interface ProviderPayRecoveryContentProps {
  readonly initialData?: ProviderFinanceSnapshot;
  readonly api?: PayRecoveryApi;
  /** Explicit language override for tests; default follows i18n language. */
  readonly lang?: string;
  readonly windowWidth?: number;
  readonly fontScale?: number;
}

export function ProviderPayRecoveryContent(props: ProviderPayRecoveryContentProps) {
  const { i18n } = useTranslation();
  const lang = props.lang ?? i18n.language;
  const labels = labelsFor(lang);
  const flagOn = isKuxfOn(PAY_PROVIDER_VIEWS);
  const snap = props.initialData ?? UNINTEGRATED_EMPTY_SNAPSHOT;
  const api = props.api ?? createNotIntegratedPayRecoveryApi();
  const vm = buildProviderPayViewModel({ snapshot: snap, flagOn, labels });
  const win = useWindowDimensions();
  const accessOn = isKuxfOn(KUXF_ACCESSIBILITY);
  const adaptiveOn = isKuxfOn(KUXF_ADAPTIVE_LAYOUT);
  const smartOn = isSmartFormsOn();
  const grid = recoveryBalanceGrid({ width: props.windowWidth ?? win.width, fontScale: props.fontScale ?? win.fontScale, lang, enabled: adaptiveOn });

  const [dSubject, setDSubject] = useState("");
  const [dReason, setDReason] = useState<string>(DISPUTE_REASON_CODES[0]);
  const [aSubject, setAReasonSubject] = useState("");
  const [aReason, setAReason] = useState<string>(APPEAL_REASON_CODES[0]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ textKey: LabelKey; code: string | null } | null>(null);
  const dField = smartOn ? smartFormFieldState({ providerRef: snap.providerRef, country: snap.country, subjectRef: dSubject, reasonCode: dReason }, { subjectRef: "", reasonCode: DISPUTE_REASON_CODES[0] }, "dispute") : null;
  const aField = smartOn ? smartFormFieldState({ providerRef: snap.providerRef, country: snap.country, subjectRef: aSubject, reasonCode: aReason }, { subjectRef: "", reasonCode: APPEAL_REASON_CODES[0] }, "appeal") : null;
  const dSubjErr = dField && dField.dirtyFields.includes("subjectRef") ? dField.subjectErrorKey : null;
  const aSubjErr = aField && aField.dirtyFields.includes("subjectRef") ? aField.subjectErrorKey : null;

  const runAttempt = async (run: () => Promise<AttemptOutcome>) => {
    if (busy) return;
    setBusy(true);
    try {
      const r: AttemptOutcome = await run();
      if (r.state === "validation") setNotice({ textKey: r.errorLabelKey, code: null });
      else setNotice({ textKey: r.ok ? "actionSuccess" : r.code === "NOT_INTEGRATED" ? "actionNotIntegrated" : "actionFailed", code: r.code });
    } catch {
      setNotice({ textKey: "actionFailed", code: "UNAVAILABLE" });
    } finally {
      setBusy(false);
    }
  };

  if (!vm.flagOn) {
    return (
      <Card testID="provider-pay-flag-off" style={{ gap: space[2] }}>
        <Banner tone="warning" body={labels.flagOffText} testID="provider-pay-flag-off-banner" />
        <T variant="body">{labels.linkExisting}</T>
      </Card>
    );
  }

  return (
    <View style={{ gap: space[3] }} testID="provider-pay-content">
      <Stack gap={space[1]}>
        <Row gap={space[2]} style={{ flexWrap: "wrap" }}>
          <T variant="title">{vm.title}</T>
          {vm.integration === "FIXTURE_PREVIEW" ? <Badge label={labels.previewBadge} tone="ocean" /> : null}
        </Row>
        <T variant="small" muted>{vm.subtitle}</T>
      </Stack>

      <Banner tone={vm.integration === "FIXTURE_PREVIEW" ? "ink" : "warning"} body={vm.bannerText} testID="provider-pay-banner" />

      {notice ? (
        <View testID="provider-pay-notice" accessibilityLiveRegion="polite" style={{ gap: space[1] }}>
          <T variant="body" weight="medium">{labels[notice.textKey]}</T>
          {notice.code ? <T variant="caption" forceLatin>{notice.code}</T> : null}
        </View>
      ) : null}

      <Card testID="provider-pay-gate-card" style={{ gap: space[1] }}>
        <Row gap={space[2]} style={{ flexWrap: "wrap" }}>
          <T variant="h2">{vm.gateTitle}</T>
          <Badge label={vm.gateLabel} tone={vm.gateActive ? "success" : "warning"} />
        </Row>
        <T variant="small" muted>{vm.gateNote}</T>
        {vm.gateMissing.map((k) => <T key={k} variant="caption" forceLatin>{k}</T>)}
      </Card>

      <View testID="provider-balance-cards" style={grid.containerStyle ? { gap: space[2], ...grid.containerStyle } : { gap: space[2] }}>
        {vm.currencyCards.length === 0 ? <Card style={{ padding: space[3] }}><T variant="small" muted>{labels.emptyText}</T></Card> : null}
        {vm.currencyCards.map((b) => (
          <Card key={b.currency} testID={`provider-bal-${b.currency}`} style={grid.cardWidth !== null ? { gap: space[1], width: grid.cardWidth } : { gap: space[1] }}>
            <T variant="h2" forceLatin>{b.currency}</T>
            {b.lines.map((line, i) => <T key={i} variant="body" {...numberOfLinesProps("clinical-value", accessOn)}>{line}</T>)}
          </Card>
        ))}
      </View>

      <Card testID="provider-payouts-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.payoutsTitle}</T>
        {vm.payoutLines.length ? vm.payoutLines.map((line, i) => <T key={i} variant="small">{line}</T>) : <T variant="small" muted>{labels.emptyText}</T>}
      </Card>

      <Card testID="provider-recoveries-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.recoveriesTitle}</T>
        {vm.recoveryLines.length ? vm.recoveryLines.map((line, i) => <T key={i} variant="small">{line}</T>) : <T variant="small" muted>{labels.emptyText}</T>}
      </Card>

      <Card testID="provider-holds-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.holdsTitle}</T>
        <T variant="small" muted>{labels.holdsNote}</T>
        {vm.holdRows.length ? vm.holdRows.map((h) => (
          <View key={h.id} style={{ gap: space[1] }} testID={`provider-hold-${h.id}`} {...(accessOn ? { accessible: true, accessibilityLabel: composeA11yLabel([h.header, h.lines[0], h.lines[2], h.lines[3]], lang) } : {})}>
            <T variant="body" forceLatin weight="semibold">{h.id}</T>
            {h.lines.map((line, i) => <T key={i} variant="small">{line}</T>)}
          </View>
        )) : <T variant="small" muted>{labels.emptyText}</T>}
      </Card>

      <Card testID="provider-statements-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.statementsTitle}</T>
        {vm.statements.length ? vm.statements.map((s) => (
          <View key={s.id} style={{ gap: space[1] }}>
            <T variant="small" forceLatin>{s.text}</T>
            <Button small variant="secondary" title={vm.downloadLabel} disabled={busy} testID={`download-${s.id}`} {...(accessOn ? { accessibilityLabel: composeA11yLabel([vm.downloadLabel, s.text], lang) } : {})} onPress={() => void runAttempt(() => runDownloadAttempt(api, { statementId: s.id, providerRef: snap.providerRef }))} />
          </View>
        )) : <T variant="small" muted>{labels.emptyText}</T>}
      </Card>

      <Card testID="provider-dispute-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.disputeTitle}</T>
        <Field label={labels.subjectLabel} placeholder={labels.subjectPlaceholder} value={dSubject} onChangeText={setDSubject} testID="dispute-subject-input" {...(dSubjErr ? { accessibilityHint: labels[dSubjErr] } : {})} />
        {dSubjErr ? <T variant="caption" testID="dispute-subject-field-error">{labels[dSubjErr]}</T> : null}
        <T variant="label">{labels.reasonLabel}</T>
        <Row gap={space[2]} style={{ flexWrap: "wrap" }}>
          {DISPUTE_REASON_CODES.map((c) => (
            <Chip key={c} label={labels[disputeReasonLabelKey(c)]} selected={dReason === c} onPress={() => setDReason(c)} testID={`dispute-reason-${c}`} />
          ))}
        </Row>
        <Button title={labels.submitDispute} disabled={busy} testID="submit-dispute" {...(accessOn ? { accessibilityLabel: composeA11yLabel([labels.submitDispute, labels.disputeTitle], lang) } : {})} onPress={() => void runAttempt(() => runDisputeAttempt(api, { providerRef: snap.providerRef, country: snap.country, subjectRef: dSubject, reasonCode: dReason }))} />
      </Card>

      <Card testID="provider-appeal-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.appealTitle}</T>
        <Field label={labels.subjectLabel} placeholder={labels.subjectPlaceholder} value={aSubject} onChangeText={setAReasonSubject} testID="appeal-subject-input" {...(aSubjErr ? { accessibilityHint: labels[aSubjErr] } : {})} />
        {aSubjErr ? <T variant="caption" testID="appeal-subject-field-error">{labels[aSubjErr]}</T> : null}
        <T variant="label">{labels.reasonLabel}</T>
        <Row gap={space[2]} style={{ flexWrap: "wrap" }}>
          {APPEAL_REASON_CODES.map((c) => (
            <Chip key={c} label={labels[appealReasonLabelKey(c)]} selected={aReason === c} onPress={() => setAReason(c)} testID={`appeal-reason-${c}`} />
          ))}
        </Row>
        <Button title={labels.submitAppeal} disabled={busy} testID="submit-appeal" {...(accessOn ? { accessibilityLabel: composeA11yLabel([labels.submitAppeal, labels.appealTitle], lang) } : {})} onPress={() => void runAttempt(() => runAppealAttempt(api, { providerRef: snap.providerRef, country: snap.country, subjectRef: aSubject, reasonCode: aReason }))} />
      </Card>

      <Card testID="provider-thread-card" style={{ gap: space[2] }}>
        <T variant="h2">{labels.threadTitle}</T>
        <T variant="small" muted>{labels.threadNote}</T>
        {vm.threadLines.length ? vm.threadLines.map((line, i) => <T key={i} variant="small">{line}</T>) : <T variant="small" muted>{labels.emptyText}</T>}
      </Card>
    </View>
  );
}

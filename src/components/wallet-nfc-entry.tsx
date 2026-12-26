import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { Button, Card, Row, T } from "@/components/ui";
import { KUXF_ACCESSIBILITY, KUXF_ADAPTIVE_LAYOUT, KUXF_NFC, KUXF_WALLET, isKuxfOn } from "@/lib/kuxfFlags";
import { composeA11yLabel, walletActionRowLayout } from "@/lib/kuxfScreenAdoption";
import { isNfcEntryAllowed, isWalletEntryAllowed } from "@/lib/walletNfcEntryPolicy";
import { walletNfcLabels } from "@/lib/walletNfcLabels";

export interface WalletNfcEntryCardProps {
  readonly platform: string;
  readonly templateId: string;
  readonly codeText: string;
  readonly onAddToWallet?: () => Promise<{ status: string }>;
  readonly onReadNfc?: () => Promise<{ status: string }>;
  readonly windowWidth?: number;
}

/**
 * Entry points for wallet add and NFC read behind kuxf.wallet / kuxf.nfc and the capability matrix.
 * Both hide when their kill switch is OFF or matrix status is UNSUPPORTED. The in-app code block always renders.
 * Never claims a pass added unless an injected handler returned status "added"; no hard-coded strings (labels table).
 */
export function WalletNfcEntryCard({ platform, templateId, codeText, onAddToWallet, onReadNfc, windowWidth }: WalletNfcEntryCardProps) {
  const win = useWindowDimensions();
  const { i18n } = useTranslation();
  const labels = walletNfcLabels(i18n.language);
  const [statusText, setStatusText] = useState<string | null>(null);

  const walletVisible = isWalletEntryAllowed({ flagOn: isKuxfOn(KUXF_WALLET), platform, templateId });
  const nfcVisible = isNfcEntryAllowed({ flagOn: isKuxfOn(KUXF_NFC), platform });
  const accessOn = isKuxfOn(KUXF_ACCESSIBILITY);
  const adaptiveOn = isKuxfOn(KUXF_ADAPTIVE_LAYOUT);

  const pressWallet = async () => {
    if (!onAddToWallet) { setStatusText(labels.walletUnavailable); return; }
    try {
      const r = await onAddToWallet();
      setStatusText(r && r.status === "added" ? labels.walletAdded : labels.walletUnavailable);
    } catch {
      setStatusText(labels.walletUnavailable);
    }
  };
  const pressNfc = async () => {
    if (!onReadNfc) { setStatusText(labels.nfcUnavailable); return; }
    try {
      const r = await onReadNfc();
      setStatusText(r && r.status === "read" ? labels.nfcReadDone : labels.nfcUnavailable);
    } catch {
      setStatusText(labels.nfcUnavailable);
    }
  };

  return (
    <Card testID="wallet-nfc-entry-card" style={{ gap: 10 }}>
      {walletVisible || nfcVisible ? (
        <Row gap={8} style={walletActionRowLayout({ width: windowWidth ?? win.width, lang: i18n.language, enabled: adaptiveOn })}>
          {walletVisible ? <Button small variant="secondary" title={labels.addToWallet} onPress={() => void pressWallet()} testID="wallet-add-button" /> : null}
          {nfcVisible ? <Button small variant="secondary" title={labels.scanNfc} onPress={() => void pressNfc()} testID="nfc-scan-button" /> : null}
        </Row>
      ) : null}
      {statusText !== null ? <T variant="small" testID="wallet-nfc-status" accessibilityLiveRegion="polite">{statusText}</T> : null}
      <View testID="in-app-code" style={{ gap: 2 }} {...(accessOn ? { accessible: true, accessibilityLabel: composeA11yLabel([labels.inAppCodeLabel, codeText], i18n.language) } : {})}>
        <T variant="caption" muted>{labels.inAppCodeLabel}</T>
        <T variant="body" forceLatin>{codeText}</T>
      </View>
    </Card>
  );
}

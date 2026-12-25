import { Platform } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Screen } from "@/components/ui";
import { WalletNfcEntryCard } from "@/components/wallet-nfc-entry";
import { walletNfcLabels } from "@/lib/walletNfcLabels";

/** Wallet pass and NFC read entry screen (WN-10). Native ports are injected by the app host when native modules are added. */
export default function WalletNfcScreen() {
  const { i18n } = useTranslation();
  const labels = walletNfcLabels(i18n.language);
  const params = useLocalSearchParams<{ code?: string }>();
  const codeText = typeof params.code === "string" && params.code.length > 0 ? params.code : labels.manualCodeHint;
  return (
    <Screen title={labels.menuTitle} testID="wallet-nfc-screen">
      <WalletNfcEntryCard platform={Platform.OS} templateId="provider_identification" codeText={codeText} />
    </Screen>
  );
}

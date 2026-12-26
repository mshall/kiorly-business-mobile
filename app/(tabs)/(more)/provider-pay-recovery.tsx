import { useTranslation } from "react-i18next";
import { Screen } from "@/components/ui";
import { ProviderPayRecoveryContent } from "@/components/provider-pay-recovery";
import { providerPayLabels } from "@/lib/providerPayLabels";

/** Provider balance and recovery screen (PAY-UI-U12 PR 2). Default shows honest NOT_INTEGRATED state until U10 client is wired. */
export default function ProviderPayRecoveryScreen() {
  const { i18n } = useTranslation();
  const labels = providerPayLabels(i18n.language);
  return (
    <Screen title={labels.title} testID="provider-pay-recovery-screen">
      <ProviderPayRecoveryContent />
    </Screen>
  );
}

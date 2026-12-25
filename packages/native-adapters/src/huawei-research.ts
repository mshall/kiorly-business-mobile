export const HUAWEI_RESEARCH_DATE = "2026-12-25" as const;

export interface HuaweiResearchSource {
  readonly id: string;
  readonly url: string;
  readonly readStatus: "READABLE_MAIN_TEXT" | "READABLE_TABLE" | "MISMATCHED_PAGE" | "SHELL_ONLY" | "SNIPPET_ONLY";
  readonly readableFacts: readonly string[];
  readonly unverifiedFacts: readonly string[];
}

/** Read-only official-page research snapshot for WN-07. UNSUPPORTED is chosen because pass API schemas and target region support are not verified. */
export const HUAWEI_SUPPORT_RESEARCH: readonly HuaweiResearchSource[] = Object.freeze([
  Object.freeze({
    id: "wallet-kit-landing",
    url: "https://developer.huawei.com/consumer/en/hms/huawei-walletkit/",
    readStatus: "READABLE_MAIN_TEXT",
    readableFacts: Object.freeze([
      "Page describes wallet pass categories including loyalty cards and vouchers, boarding passes, event tickets and transit passes.",
      "Page makes marketing claims of one SDK and coverage over 90 percent of live network devices worldwide; device reach is not a country pass support list.",
      "Page footer included a Chinese system error toast string in extracted text.",
    ]),
    unverifiedFacts: Object.freeze([
      "Wallet Kit developer pass template ids, schemas and versions for Kiorly closed templates.",
      "Egypt, KSA and UAE Wallet Kit pass API availability and service approval criteria.",
      "SDK version and host requirements for our Expo native module target.",
    ]),
  }),
  Object.freeze({
    id: "consumer-wallet-card-availability",
    url: "https://consumer.huawei.com/en/support/content/en-us16004923/",
    readStatus: "READABLE_TABLE",
    readableFacts: Object.freeze([
      "Consumer Wallet app support table lists bank cards in Russia, Hong Kong, Macao, Pakistan, Singapore, Thailand, South Africa, Germany, Austria and Malaysia; Egypt is not in that bank card list.",
      "Transport cards listed for Hong Kong and Dubai; access cards list includes United Arab Emirates but not Egypt.",
      "Loyalty cards, gift cards and coupons are listed as Global in the consumer app table.",
    ]),
    unverifiedFacts: Object.freeze([
      "Consumer app card markets are not a developer Wallet Kit pass API country matrix; developer pass availability for EG, KSA and AE stays UNVERIFIED.",
    ]),
  }),
  Object.freeze({
    id: "add-to-huawei-wallet-button-style",
    url: "https://developer.huawei.com/consumer/en/doc/hmscore-guides/guide-appendix-ux-0000001051368304/",
    readStatus: "READABLE_MAIN_TEXT",
    readableFacts: Object.freeze([
      "Add to HUAWEI Wallet button appendix states the button is currently only available in black (#FF1D1D1E background, 16px corner radius, 64px white text).",
    ]),
    unverifiedFacts: Object.freeze(["Pass template eligibility, issuer onboarding and country availability are not stated on this button style page."]),
  }),
  Object.freeze({
    id: "wallet-kit-android-overview-url",
    url: "https://developer.huawei.com/consumer/en/doc/hmscore-guides/overview-dev-android-0000001050071671",
    readStatus: "MISMATCHED_PAGE",
    readableFacts: Object.freeze([
      "URL appeared in search results under a Wallet Kit service introduction title, but fetched body returned Health Service Kit API content (DataController, HealthRecordController, AutoRecorderController).",
    ]),
    unverifiedFacts: Object.freeze(["Wallet Kit Android client overview, SDK version and device/HMS Core version matrix were NOT read from this URL."]),
  }),
  Object.freeze({
    id: "wallet-kit-web-guide-url",
    url: "https://developer.huawei.com/consumer/en/doc/hmscore-guides/web-usage-guide-0000001208219795/",
    readStatus: "SHELL_ONLY",
    readableFacts: Object.freeze(["Fetch returned only the site cookie-consent shell text; article body was not readable."]),
    unverifiedFacts: Object.freeze(["Wallet Kit web claim flow and applicability to our pass types remain UNVERIFIED."]),
  }),
  Object.freeze({
    id: "huawei-nfc-docs-search",
    url: "https://developer.huawei.com/consumer/en/hms/huawei-walletkit/",
    readStatus: "SNIPPET_ONLY",
    readableFacts: Object.freeze([
      "Official-domain search returned HarmonyOS NFC reference snippets (NfcController for controller state management on HarmonyOS NEXT) and unrelated kit results; no HMS Android NFC pass adapter guide was confirmed.",
    ]),
    unverifiedFacts: Object.freeze([
      "HMS Android NFC tag read integration path for our opaque handle without Google mobile services is UNVERIFIED.",
      "Plain Android NfcAdapter behaviour on HMS-only target hardware is UNVERIFIED until a human physical device run.",
      "HarmonyOS NEXT pass tag read adapter availability is UNVERIFIED.",
    ]),
  }),
]);

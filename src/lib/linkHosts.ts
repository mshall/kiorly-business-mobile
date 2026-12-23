// V4-C (07): the link hosts of this build, as app.config.ts wrote them into `extra` (compile-time configuration, no host literal in code).
// `extra` travels with the native binary; EXPO_PUBLIC_LINK_HOSTS stays the first choice for the app's own hosts.
import Constants from "expo-constants";
import { configuredHosts } from "./deepLink";

const extra = () => (Constants.expoConfig?.extra ?? {}) as { linkHosts?: string; patientLinkHosts?: string };
export const businessHosts = (): string[] => configuredHosts(process.env.EXPO_PUBLIC_LINK_HOSTS ?? extra().linkHosts ?? "");
export const patientHosts = (): string[] => configuredHosts(extra().patientLinkHosts ?? "");

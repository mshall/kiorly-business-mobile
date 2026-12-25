import { createLinkResolver, isOpaqueId, type TableConfig } from "../../../packages/deep-links/src";
import type { DeepLinkBuildFn, DeepLinkResolveFn, QuietLinkPorts, TapDeps } from "../../../packages/notification-actions/src";
import type { QuietPayloadInput } from "../../../packages/notification-actions/src";

export function makeDeepLinksFixture() {
  const table: TableConfig = {
    schemes: ["kiorlytest"],
    maxSegments: 4,
    routes: [
      { kind: "inbox", heads: ["inbox"], route: (arg: string) => `/inbox/${arg}`, arg: { type: "id", test: (v: string) => (isOpaqueId(v) ? v : null) }, requiresSignIn: true },
      { kind: "profile", heads: ["profile"], route: "/profile", requiresSignIn: false },
      { kind: "schemepage", heads: ["schemepage"], route: "/schemepage", via: "scheme", requiresSignIn: false },
    ],
  };
  const resolver = createLinkResolver(table);
  const buildLink: DeepLinkBuildFn = resolver.build; // compile-time structural proof of build signature match
  const resolveLink: DeepLinkResolveFn = resolver.resolve; // compile-time structural proof of resolve signature match
  const links: QuietLinkPorts = { buildLink, buildOptions: { via: "scheme" } };
  const tapDeps: TapDeps = { resolveLink };
  return { resolver, links, tapDeps, buildLink, resolveLink };
}

export function baseInput(): QuietPayloadInput {
  return {
    categoryId: "reminder",
    reference: "handle123456",
    target: { kind: "inbox", id: "item_123" },
    actionIds: ["open"],
    locale: "en",
  };
}

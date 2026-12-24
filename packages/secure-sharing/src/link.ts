import { ShareError } from "./errors";
import { isShareId } from "./ids";
import { createMessages } from "./messages";
import type { ShareLinkBuilder, ShareLinkOptions, ShareLocale } from "./types";

export const SHARE_LINK_KIND = "share" as const;
export const SHARE_LINK_HEAD = "s" as const;
export const MAX_SHARE_LINK_LENGTH = 512;

/** Route definition an app adds to its `@kiorly/deep-links` table (same shape as deep-links `IdRoute`): `/s/<shr_...>`, opaque handle only, no sign-in (the link alone grants nothing; the access code and, for clinical content, recipient verification do). The resolved in-app screen asks for the code. */
export const SHARE_ROUTE = Object.freeze({
  kind: SHARE_LINK_KIND,
  heads: Object.freeze([SHARE_LINK_HEAD]),
  via: "any" as const,
  requiresSignIn: false,
  arg: Object.freeze({ type: "id" as const, test: /^shr_[0-9a-hjkmnp-tv-z]{26}$/ }),
  route: (id: string): string => `/shared/${id}`,
});

/**
 * The ONLY way this package makes a link: through the deep-links builder port with a share handle. The result must be a plain link that ends in the handle:
 * no query, no fragment, no user info, no whitespace. The access code never goes near this function.
 */
export function buildShareLink(build: ShareLinkBuilder, shareId: string, options: ShareLinkOptions): string {
  if (!isShareId(shareId)) throw new ShareError("SHARE_LINK_INVALID");
  let link: string | null;
  try { link = build(SHARE_LINK_KIND, { id: shareId }, options); } catch { throw new ShareError("SHARE_LINK_INVALID"); }
  if (typeof link !== "string" || link.length === 0 || link.length > MAX_SHARE_LINK_LENGTH || /[?#@\s]/.test(link) || !link.endsWith(`/${SHARE_LINK_HEAD}/${shareId}`)) throw new ShareError("SHARE_LINK_INVALID");
  return link;
}

/** Content for the system share sheet: a fixed, generic sentence and the link. No code, no name, no category, no expiry. */
export function buildSharePayload(link: string, locale: ShareLocale): { readonly message: string; readonly url: string } {
  return Object.freeze({ message: createMessages(locale)("share.sheet_message"), url: link });
}

// Design tokens now come from the pinned @kiorly/ui-components release (D-AM, W351): this file only keeps the import path and the `KxTheme`/`KxScheme`/`KxColors` names
// this app already uses, and the default export. The generated local copy of tokens.json (src/brand/theme.ts) is retired.
import { theme } from "@kiorly/ui-components/tokens";

export { theme, colorsFor, shadow } from "@kiorly/ui-components/tokens";
export type { Theme as KxTheme, Scheme as KxScheme, Colors as KxColors } from "@kiorly/ui-components/tokens";
export default theme;

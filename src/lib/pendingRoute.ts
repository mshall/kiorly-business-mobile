// A staff deep link that needs a session is held here and replayed once signed in. In memory only; never contains a token.
// One pending-route store per app (`@kiorly/deep-links`): this module keeps the old function names so callers and tests stay as they were.
import { createPendingRouteStore } from "@kiorly/deep-links";

const store = createPendingRouteStore();
export const setPendingRoute = (route: string | null) => { store.set(route); };
export const takePendingRoute = (): string | null => store.take();
export const peekPendingRoute = (): string | null => store.peek();

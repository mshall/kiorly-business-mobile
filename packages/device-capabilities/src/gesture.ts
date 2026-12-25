const pasteGestureBrand: unique symbol = Symbol("kiorly.paste.gesture");
const consumed = new WeakSet<object>();

export type ExplicitPasteGesture = { readonly [pasteGestureBrand]: true };

/** Mint a single-use paste token in a UI event handler. Tokens are not transferable between gestures. */
export function createPasteGesture(): ExplicitPasteGesture {
  return { [pasteGestureBrand]: true } as ExplicitPasteGesture;
}

export function isExplicitPasteGesture(value: unknown): value is ExplicitPasteGesture {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { [k: symbol]: unknown })[pasteGestureBrand] === true &&
    !consumed.has(value)
  );
}

/** Atomically checks and burns a token before any clipboard read starts (concurrent reuse loses). */
export function consumePasteGesture(value: unknown): value is ExplicitPasteGesture {
  if (!isExplicitPasteGesture(value)) return false;
  consumed.add(value as object);
  return true;
}

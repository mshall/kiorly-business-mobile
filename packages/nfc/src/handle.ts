const values = new WeakMap<object, string>();

/** The opaque handle read from a tag. It prints as `[tag]` in every string, JSON and inspect path; only `reveal()` returns the value. */
export class TagHandle {
  constructor(value: string) { values.set(this, value); Object.freeze(this); }
  reveal(): string { return values.get(this) as string; }
  toString(): string { return "[tag]"; }
  toJSON(): string { return "[tag]"; }
  [Symbol.for("nodejs.util.inspect.custom")](): string { return "[tag]"; }
}
export const isTagHandle = (v: unknown): v is TagHandle => typeof v === "object" && v !== null && values.has(v);

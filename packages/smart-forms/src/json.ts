import { SmartFormsError } from "./errors";

const MAX_DEPTH = 32;

export function canonicalJson(value: unknown): string {
  const build = (v: unknown, depth: number, ancestors: Set<object>): string => {
    if (v === null) return "null";
    const t = typeof v;
    if (t === "boolean") return v ? "true" : "false";
    if (t === "number") {
      if (!Number.isFinite(v as number)) throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
      return JSON.stringify(v);
    }
    if (t === "string") return JSON.stringify(v);
    if (t === "undefined") throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
    if (t !== "object") throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
    if (depth > MAX_DEPTH || ancestors.has(v as object)) throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
    ancestors.add(v as object);
    try {
      if (Array.isArray(v)) {
        const parts: string[] = [];
        for (let i = 0; i < v.length; i++) {
          if (!(i in v)) throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
          parts.push(build(v[i], depth + 1, ancestors));
        }
        return `[${parts.join(",")}]`;
      }
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
      const obj = v as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const k of keys) {
        if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
        if (obj[k] === undefined) continue;
        parts.push(`${JSON.stringify(k)}:${build(obj[k], depth + 1, ancestors)}`);
      }
      return `{${parts.join(",")}}`;
    } finally {
      ancestors.delete(v as object);
    }
  };
  return build(value, 0, new Set());
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(canonicalJson(value)) as T;
}

import { PrintError } from "../errors";
import type { PrintTemplate } from "../types";

export interface TemplateRegistry {
  register(template: PrintTemplate<any>): void;
  /** Latest version when `version` is omitted. Throws UNKNOWN_TEMPLATE. */
  get(id: string, version?: number): PrintTemplate<any>;
  list(): { id: string; version: number }[];
}

/** Closed registry: ids are explicit, a (id, version) pair registers once, and nothing is resolved by pattern. */
export function createTemplateRegistry(initial: readonly PrintTemplate<any>[] = []): TemplateRegistry {
  const byId = new Map<string, Map<number, PrintTemplate<any>>>();
  const registry: TemplateRegistry = {
    register(t) {
      if (!/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(t.id) || !Number.isInteger(t.version) || t.version < 1) throw new RangeError("invalid template id or version");
      const versions = byId.get(t.id) ?? new Map<number, PrintTemplate<any>>();
      if (versions.has(t.version)) throw new RangeError("template version already registered");
      versions.set(t.version, t);
      byId.set(t.id, versions);
    },
    get(id, version) {
      const versions = byId.get(id);
      if (!versions) throw new PrintError("UNKNOWN_TEMPLATE");
      const v = version ?? Math.max(...versions.keys());
      const t = versions.get(v);
      if (!t) throw new PrintError("UNKNOWN_TEMPLATE");
      return t;
    },
    list: () => [...byId.entries()].flatMap(([id, vs]) => [...vs.keys()].map((version) => ({ id, version }))).sort((a, b) => a.id.localeCompare(b.id) || a.version - b.version),
  };
  for (const t of initial) registry.register(t);
  return registry;
}

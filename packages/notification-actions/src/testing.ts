/** Test-only spies and port fakes; not re-exported from main entry. */
import type { AckLedgerPort, BuildOptionsLike, ClassBAckOperation, DeepLinkBuildFn, DeepLinkResolveFn } from "./types";

export function createBuildLinkSpy(impl: DeepLinkBuildFn): DeepLinkBuildFn & { calls: { kind: string; arg: { readonly id?: string; readonly key?: string } | undefined; options: BuildOptionsLike }[] } {
  const calls: { kind: string; arg: { readonly id?: string; readonly key?: string } | undefined; options: BuildOptionsLike }[] = [];
  const fn: DeepLinkBuildFn = (kind, arg, options) => { calls.push({ kind, arg, options }); return impl(kind, arg, options); };
  return Object.assign(fn, { calls });
}

export function createResolveLinkSpy<T>(impl: (raw: unknown) => T): DeepLinkResolveFn & { calls: unknown[] } {
  const calls: unknown[] = [];
  const fn = (raw: unknown): T => { calls.push(raw); return impl(raw); };
  return Object.assign(fn, { calls }) as unknown as DeepLinkResolveFn & { calls: unknown[] };
}

export function createAckLedgerFake(error?: Error): AckLedgerPort & { claimCalls: string[] } {
  const set = new Set<string>();
  const claimCalls: string[] = [];
  const api = {
    claimCalls,
    async claim(key: string): Promise<boolean> {
      claimCalls.push(key);
      if (error) throw error;
      if (set.has(key)) return false;
      set.add(key);
      return true;
    },
  };
  return api;
}

export function createSendSpy(
  impl?: (op: ClassBAckOperation) => Promise<boolean>,
  opts?: { result?: boolean; error?: Error },
): ((op: ClassBAckOperation) => Promise<boolean>) & { calls: ClassBAckOperation[] } {
  const calls: ClassBAckOperation[] = [];
  const fn = async (op: ClassBAckOperation): Promise<boolean> => {
    calls.push(op);
    if (opts?.error) throw opts.error;
    if (opts?.result !== undefined) return opts.result;
    return impl ? impl(op) : true;
  };
  return Object.assign(fn, { calls });
}

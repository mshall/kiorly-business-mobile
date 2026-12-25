/** Test-only port spies and fakes. Not exported from the main entry; package root stays pure. */
import type { ClipboardWritePort, PermissionPort, PermissionPortResult } from "./types";

export function createClipboardReaderSpy(value?: string | null, opts?: { error?: Error }): (() => Promise<string | null>) & { calls: number } {
  let count = 0;
  const fn = async (): Promise<string | null> => {
    count += 1;
    fn.calls = count;
    if (opts?.error) throw opts.error;
    return value === undefined ? null : value;
  };
  fn.calls = 0;
  return fn;
}

export function createClipboardWriterSpy(initial?: string, opts?: { result?: boolean; error?: Error }): ClipboardWritePort & { calls: string[]; currentValue(): string } {
  let current = initial ?? "";
  const api = {
    calls: [] as string[],
    currentValue: () => current,
    async write(text: string): Promise<boolean> {
      api.calls.push(text);
      if (opts?.error) throw opts.error;
      if (opts?.result === false) return false;
      current = text;
      return true;
    },
  };
  return api;
}

export function createPermissionPortFake(opts: {
  queryResult?: PermissionPortResult;
  requestResult?: PermissionPortResult;
  queryError?: Error;
  requestError?: Error;
} = {}): PermissionPort & { queryCalls: number; requestCalls: number } {
  const api = {
    queryCalls: 0,
    requestCalls: 0,
    async query(): Promise<PermissionPortResult> {
      api.queryCalls += 1;
      if (opts.queryError) throw opts.queryError;
      return opts.queryResult === undefined ? "undetermined" : opts.queryResult;
    },
    async request(): Promise<PermissionPortResult> {
      api.requestCalls += 1;
      if (opts.requestError) throw opts.requestError;
      return opts.requestResult === undefined ? "granted" : opts.requestResult;
    },
  };
  return api;
}

export function createProbeFake(valueOrFn: unknown): (() => Promise<unknown>) & { calls: number } {
  let count = 0;
  const fn = async (): Promise<unknown> => {
    count += 1;
    fn.calls = count;
    const v = typeof valueOrFn === "function" ? (valueOrFn as () => unknown)() : valueOrFn;
    return Promise.resolve(v);
  };
  fn.calls = 0;
  return fn;
}

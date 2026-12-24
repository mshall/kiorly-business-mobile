/** Short sortable id. Uses the platform random source when there is one; ids only need to be unique, they are not secrets. */
export function randomPart(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) { const a = c.getRandomValues(new Uint32Array(2)); return (a[0].toString(36) + a[1].toString(36)).slice(0, 8).padEnd(8, "0"); }
  return Math.random().toString(36).slice(2, 10).padEnd(8, "0");
}
export const uid = (): string => `${Date.now().toString(36)}-${randomPart()}`;

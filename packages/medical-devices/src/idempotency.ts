export function buildIdempotencyKey(deviceHandleHash: string, sequenceNumber: number | null, takenAt: string | null): string {
  return JSON.stringify([deviceHandleHash, sequenceNumber, takenAt]);
}

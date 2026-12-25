import type { EncodeOutput, EncodeRequest, MediaConfig, MediaInput } from "../../../packages/media-optimization/src";

export const photo = (o: Partial<MediaInput> = {}): MediaInput => ({ mediaClass: "attachment", mime: "image/jpeg", width: 4000, height: 3000, bytes: 6_000_000, metadata: "has_location", ...o });

/** Size model: bytes grow with pixel count and quality, like a real JPEG encoder (synthetic, no pixels). */
export function fakeEncoder(srcW: number, srcH: number, k = 0.5) {
  const calls: EncodeRequest[] = []; const released: string[] = []; let n = 0;
  const encode = async (_src: string, req: EncodeRequest): Promise<EncodeOutput> => {
    calls.push(req);
    const scale = Math.min(1, req.longEdgePx / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale)); const height = Math.max(1, Math.round(srcH * scale));
    n += 1;
    return { ref: `out-${n}`, bytes: Math.max(1, Math.floor(width * height * (req.outputMime === "image/png" ? 1 : req.quality) * k)), width, height };
  };
  return { encode, release: (r: string) => { released.push(r); }, calls, released };
}

export function config(enc: ReturnType<typeof fakeEncoder> | null, extra: Partial<MediaConfig> = {}): MediaConfig {
  return { isEnabled: true, ...(enc ? { ports: { encode: enc.encode, release: enc.release } } : {}), ...extra } as MediaConfig;
}

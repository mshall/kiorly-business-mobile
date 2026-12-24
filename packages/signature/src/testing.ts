import { StrokeRecorder, type SignatureSurfacePort, type StrokeCapture, type StrokeSink, type Surface, type SurfaceHandle } from "./strokes";

/** Synthetic fixtures and a fake drawing surface for tests. Never real signatures. */
export function syntheticSignature(surface: Surface = { width: 600, height: 200 }, opts: { pressure?: boolean; time?: boolean; strokes?: number } = {}): StrokeCapture {
  const n = opts.strokes ?? 2;
  const strokes = [];
  let t = 0;
  for (let s = 0; s < n; s++) {
    const points = [];
    for (let i = 0; i < 40; i++) {
      const x = surface.width * (0.1 + 0.8 * (i / 39)) ;
      const y = surface.height * (0.5 + 0.25 * Math.sin((i + s * 7) / 3) * (s % 2 === 0 ? 1 : -1));
      points.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, ...(opts.time ? { t: (t += 8) } : {}), ...(opts.pressure ? { p: 0.3 + 0.4 * ((i % 10) / 10) } : {}) });
    }
    strokes.push({ points });
  }
  return { surface: { ...surface }, strokes };
}

export class FakeSurface implements SignatureSurfacePort {
  readonly kind = "fake";
  sink: StrokeSink | null = null;
  mounted = false;
  clears = 0;
  constructor(private readonly caps = { pressure: false, timestamps: false }) {}
  mount(sink: StrokeSink, _surface?: Surface): SurfaceHandle {
    this.sink = sink; this.mounted = true;
    return { capabilities: this.caps, clear: () => { this.clears++; }, unmount: () => { this.mounted = false; this.sink = null; } };
  }
  /** Plays a capture into the sink as a finger would. */
  play(capture: StrokeCapture): void {
    for (const s of capture.strokes) { s.points.forEach((p, i) => (i === 0 ? this.sink!.begin(p.x, p.y, p.t, p.p) : this.sink!.move(p.x, p.y, p.t, p.p))); this.sink!.end(); }
  }
}
export const recorderFor = (capture: StrokeCapture): StrokeRecorder => { const r = new StrokeRecorder(capture.surface); new FakeSurface().mount(r); for (const s of capture.strokes) { s.points.forEach((p, i) => (i === 0 ? r.begin(p.x, p.y, p.t, p.p) : r.move(p.x, p.y, p.t, p.p))); r.end(); } return r; };

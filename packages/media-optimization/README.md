# @kiorly/media-optimization

Photo size and quality policy for uploads (KUXF CAP-06). Pure TypeScript, zero runtime dependencies, no native code. The image encoder is an injected port.

```ts
const result = await optimizeImage({ isEnabled: flag, ports: { encode, release } }, sourceRef, { mediaClass: "attachment", mime, width, height, bytes, metadata: "unknown" }, caps);
```

| Class | Long edge | Target bytes | Quality (start / min) | Min edge |
|---|---|---|---|---|
| `avatar` | 512 | 100 000 | 0.85 / 0.6 | 256 |
| `attachment` | 2048 | 1 500 000 | 0.85 / 0.6 | 1024 |
| `preview` | 512 | 80 000 | 0.7 / 0.5 | 256 |
| `clinical_original` and any unknown class | never transformed | | | |

- Never upscales. A clean JPEG or PNG already inside the budget is returned `unchanged` without calling the encoder.
- Every transformed file is re-encoded with metadata stripped (GPS, EXIF, XMP, comments, thumbnails) after the EXIF orientation is applied. HEIC, HEIF and WebP become JPEG; PNG with alpha stays PNG (only the edge shrinks).
- Step-down loop: quality falls by 0.1 to its minimum, then the long edge shrinks by 0.8 to its minimum; at most 12 encodes; rejected attempts are released at once. Result above the target but within twice the target: `best_effort`; above: `too_large` (nothing kept).
- `NetworkCaps` (`maxLongEdgePx`, `quality`, `targetBytes`) can only lower the plan; take them from `@kiorly/network-adaptation`. Invalid values are ignored.
- Paper documents are not handled here: they belong to `@kiorly/document-capture`.
- Kill switch `kuxf.media_optimization` (default ON): OFF returns `disabled`, the app keeps its existing upload path.
- Results carry codes only; events carry status, reason code and attempt count, never a reference, name or pixel data.

## UNSUPPORTED (explicit results, never faked)
No encoder port (`NO_ENCODER`), GIF, SVG, PDF, video and any non-listed media type (`MIME_NOT_SUPPORTED`), images above 100 megapixels or 64 MiB, any clinical or unknown class. No native encoder exists yet: web canvas, Expo image manipulator and Huawei adapters need device evidence (UNVERIFIED).

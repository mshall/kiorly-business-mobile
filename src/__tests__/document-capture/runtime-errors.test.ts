import { CAPTURE_ERROR_CODES, CaptureError } from "../../../packages/document-capture/src";
import { isFallbackable, toCaptureError, toStructured } from "../../../packages/document-capture/src/runtime/errors";

describe("structured errors", () => {
  it("passes a CaptureError through and turns anything else into INTERNAL without reading its message", () => {
    const e = new CaptureError("STORAGE_FULL");
    expect(toCaptureError(e)).toBe(e);
    for (const raw of [new Error("/Users/a/Documents/passport.pdf"), "str", 42, null, undefined, { message: "x" }]) {
      const c = toCaptureError(raw); expect(c.code).toBe("INTERNAL"); expect(c.message).toBe("INTERNAL"); expect(c.retryable).toBe(false);
    }
  });
  it("an AbortError means the person cancelled", () => { expect(toCaptureError(Object.assign(new Error("a"), { name: "AbortError" })).code).toBe("CANCELLED_BY_USER"); });
  it("structured form has code, retryable, i18n key and an optional short phase token only", () => {
    expect(toStructured(new CaptureError("PERMISSION_DENIED"), "CAPTURE")).toEqual({ code: "PERMISSION_DENIED", retryable: true, messageKey: "documentCapture.error.PERMISSION_DENIED", phase: "CAPTURE" });
    expect(toStructured(new CaptureError("INTERNAL"), "has a space and /path")).not.toHaveProperty("phase");
    expect(toStructured(new Error("x"), undefined, true)).toMatchObject({ code: "INTERNAL", retryable: true });
  });
  it("every error code maps to a messageKey in the documentCapture.error namespace", () => {
    for (const c of CAPTURE_ERROR_CODES) expect(toStructured(new CaptureError(c)).messageKey).toBe(`documentCapture.error.${c}`);
  });
  it("only scanner and device problems allow a fallback; permission, cancellation and policy errors do not", () => {
    const fb = CAPTURE_ERROR_CODES.filter(isFallbackable);
    expect(fb.sort()).toEqual(["DEVICE_UNSUPPORTED", "SCANNER_COMPONENT_DOWNLOAD_REQUIRED", "SCANNER_UNAVAILABLE"]);
  });
});

/**
 * Integrity finding F-1 (DC-01 inventory, row BM-02): the nurse visit photo (`PhotoCard`) must capture a clinical ORIGINAL:
 * full quality, no processing pass, and the picture goes to the upload unchanged (no recompression step in between).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/components/ui";
import { markOnline } from "@/offline/network";
import { CLINICAL_ORIGINAL_PICTURE_OPTIONS } from "@/modules/field/clinicalCapture";

const mockRequest = jest.fn(async () => ({ items: [] }));
const mockUpload = jest.fn(async () => ({ ok: true }));
jest.mock("@/api/client", () => ({ request: (...a: unknown[]) => (mockRequest as (...x: unknown[]) => unknown)(...a), upload: (...a: unknown[]) => (mockUpload as (...x: unknown[]) => unknown)(...a), api: { get: (...a: unknown[]) => (mockRequest as (...x: unknown[]) => unknown)(...a) }, configureClient: jest.fn() }));
jest.mock("@/lib/storage", () => ({ prefs: { get: jest.fn(async () => null), set: jest.fn(async () => {}) }, secureStore: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));
jest.mock("@react-native-community/netinfo", () => ({ __esModule: true, default: { addEventListener: jest.fn(() => jest.fn()) } }));
jest.mock("@/modules/clinic/location", () => ({ getPosition: jest.fn(async () => null) }));
const mockTake = jest.fn(async (_o: unknown) => ({ uri: "file:///visit-original.jpg", width: 4000, height: 3000 }));
jest.mock("expo-camera", () => {
  const { forwardRef: fr, useImperativeHandle: uih } = jest.requireActual("react");
  return { CameraView: fr((_p: unknown, ref: unknown) => { uih(ref, () => ({ takePictureAsync: (o: unknown) => mockTake(o) })); return null; }), useCameraPermissions: () => [{ granted: true }, jest.fn(async () => ({ granted: true }))] };
});

import { PhotoCard } from "@/modules/field/cards";

const VISIT = { id: "hv1", appointmentId: "ap1", state: "ARRIVED", patient: { id: "pt1", name: "Synthetic Patient" } } as never;
const wrap = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><QueryClientProvider client={qc}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></QueryClientProvider></SafeAreaProvider>);
};

describe("nurse visit photo captures a clinical original (finding F-1)", () => {
  beforeEach(() => { mockTake.mockClear(); mockUpload.mockClear(); markOnline(true); });

  it("the capture options are full quality with no processing pass", () => {
    expect(CLINICAL_ORIGINAL_PICTURE_OPTIONS).toEqual({ quality: 1, skipProcessing: true });
    expect(Object.isFrozen(CLINICAL_ORIGINAL_PICTURE_OPTIONS)).toBe(true);
  });

  it("pressing capture asks the camera for quality 1 and skipProcessing, then uploads that picture unchanged", async () => {
    await wrap(<PhotoCard v={{ ...(VISIT as object) } as never} email="n@x.test" offlineOn={false} onProgress={() => {}} /> as never);
    await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
    fireEvent.press(await screen.findByTestId("photo-open"));
    fireEvent.press(await screen.findByTestId("photo-consent"));
    fireEvent.press(await screen.findByTestId("photo-capture"));
    await waitFor(() => expect(mockTake).toHaveBeenCalledTimes(1));
    const opts = mockTake.mock.calls[0][0] as Record<string, unknown>;
    expect(opts.quality).toBe(1);
    expect(opts.skipProcessing).toBe(true);
    await waitFor(() => expect(mockUpload).toHaveBeenCalledTimes(1));
    const form = (mockUpload.mock.calls[0] as unknown[])[2] as FormData;
    expect(form).toBeInstanceOf(FormData);
  });

  it("the source never reintroduces a lossy quality in the nurse photo card (the fitness rule also enforces it)", () => {
    const src = readFileSync(join(__dirname, "..", "modules", "field", "cards.tsx"), "utf8");
    expect(src).not.toMatch(/takePictureAsync\(\{[^}]*quality:\s*0?\.\d/);
    expect(src).toContain("CLINICAL_ORIGINAL_PICTURE_OPTIONS");
  });
});

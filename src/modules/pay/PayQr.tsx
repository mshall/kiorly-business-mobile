import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { encodeQr } from "@kiorly/barcode/qr";

/** Payment link as a QR code for the patient to scan at the desk. Always dark on white (scanners need contrast), also in dark mode. */
export default function PayQr({ value, size = 220, label }: { value: string; size?: number; label: string }) {
  // `compat: "qrcode"` reproduces the old `qrcode` library symbol exactly (segmentation, version, mask): see src/__tests__/barcode/pay-qr-golden.test.ts.
  const m = useMemo(() => { try { return encodeQr(value, { ecc: "M", compat: "qrcode" }).modules; } catch { return null; } }, [value]);
  if (!m) return null;
  const n = m.length; const q = 2; const cell = size / (n + q * 2); const rects: ReactNode[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y]![x]) rects.push(<Rect key={`${x}-${y}`} x={(x + q) * cell} y={(y + q) * cell} width={cell + 0.4} height={cell + 0.4} fill="#000" />);
  return <View accessible accessibilityRole="image" accessibilityLabel={label} testID="pay-qr" style={{ alignSelf: "center", backgroundColor: "#fff", padding: 6, borderRadius: 12 }}><Svg width={size} height={size}><Rect x={0} y={0} width={size} height={size} fill="#fff" />{rects}</Svg></View>;
}

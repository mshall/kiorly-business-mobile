import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ReactElement } from "react";
import { act, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "@/i18n";
import { ThemeProvider, dark, light, MIN_TOUCH } from "@/theme";
import { CHROME_SCALE_CAP, TEXT_SCALE_CAP, contrastRatio, touchMinFor } from "@/theme/a11y";
import { Banner, Button, Chip, T, ToastProvider } from "@/components/ui";

// W236 M-01 (text-size caps), M-08 (touch target per platform), M-09 (automated accessibility assertions), M-10 / M-11 (ratchets), W234-F02 class (contrast).
const wrap = (ui: ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></SafeAreaProvider>,
);
beforeEach(async () => { await act(async () => { await i18n.changeLanguage("en"); }); });

describe("touch target (M-08)", () => {
  it("is 48 on Android and 44 on iOS and web", () => {
    expect(touchMinFor("android")).toBe(48);
    expect(touchMinFor("ios")).toBe(44);
    expect(touchMinFor("web")).toBe(44);
  });
  it("the app constant follows the platform under test (iOS)", () => { expect(MIN_TOUCH).toBe(44); });
  it("a small Button, a Chip and the primary Button keep at least the platform minimum", async () => {
    await wrap(<><Button small title="Small" testID="b-small" /><Button title="Big" testID="b-big" /><Chip label="Chip" testID="chip" /></>);
    for (const id of ["b-small", "b-big", "chip"]) {
      const style = screen.getByTestId(id).props.style;
      const flat = typeof style === "function" ? style({ pressed: false }) : style;
      expect(Number(flat.minHeight)).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });
});

describe("text size caps (M-01)", () => {
  it("every variant has a cap between 1.3 and 2 and body copy follows the OS the furthest", () => {
    for (const [v, cap] of Object.entries(TEXT_SCALE_CAP)) { expect(cap).toBeGreaterThanOrEqual(1.3); expect(cap).toBeLessThanOrEqual(2); expect(v.length).toBeGreaterThan(0); }
    expect(TEXT_SCALE_CAP.body).toBe(2);
    expect(TEXT_SCALE_CAP.large).toBeLessThan(TEXT_SCALE_CAP.body);
  });
  it("T applies the variant cap by default and lets a caller override it", async () => {
    await wrap(<><T variant="large" testID="t-large">Title</T><T testID="t-body">Body</T><T variant="caption" maxFontSizeMultiplier={1} testID="t-over">Over</T></>);
    expect(screen.getByTestId("t-large").props.maxFontSizeMultiplier).toBe(TEXT_SCALE_CAP.large);
    expect(screen.getByTestId("t-body").props.maxFontSizeMultiplier).toBe(TEXT_SCALE_CAP.body);
    expect(screen.getByTestId("t-over").props.maxFontSizeMultiplier).toBe(1);
  });
  it("single-line chrome (button label, badge) uses the chrome cap and never turns scaling off", async () => {
    await wrap(<Button title="Save" testID="btn" />);
    const label = screen.getByText("Save");
    expect(label.props.maxFontSizeMultiplier).toBe(CHROME_SCALE_CAP);
    expect(label.props.allowFontScaling).not.toBe(false);
  });
});

describe("announced semantics (M-09)", () => {
  it("a Banner is an alert and a live region so Android announces it too", async () => {
    await wrap(<Banner tone="danger" body="Something failed" testID="bn" />);
    const n = screen.getByTestId("bn");
    expect(n.props.accessibilityRole).toBe("alert");
    expect(n.props.accessibilityLiveRegion).toBe("assertive");
  });
  it("a Button exposes its title as the accessible name and its busy/disabled state", async () => {
    await wrap(<Button title="Continue" loading testID="btn" />);
    const n = screen.getByTestId("btn");
    expect(n.props.accessibilityLabel).toBe("Continue");
    expect(n.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  });
});

describe("contrast of the palette in use (WCAG 2.2 AA)", () => {
  const text: [string, keyof typeof light, keyof typeof light, number][] = [
    ["text on ground", "text", "ground", 4.5], ["text on surface", "text", "surface", 4.5], ["muted on surface", "muted", "surface", 4.5], ["subtle text on surface", "subtleText", "surface", 4.5],
    ["button label on ink", "onInk", "ink", 4.5], ["button label on danger", "onDanger", "danger", 4.5], ["danger on its soft fill", "danger", "dangerSoft", 4.5], ["warning on its soft fill", "warning", "warningSoft", 4.5],
    ["success on its soft fill", "success", "successSoft", 4.5], ["ink as text on surface", "inkText", "surface", 4.5], ["ink as text on soft fill", "inkText", "soft", 4.5], ["link ocean on soft fill", "ink2", "soft", 4.5],
  ];
  const nonText: [string, keyof typeof light, keyof typeof light, number][] = [["input border on surface", "inputBorder", "surface", 3], ["ink outline on surface", "inkText", "surface", 3]];
  describe.each([["light", light], ["dark", dark]] as const)("%s", (_n, p) => {
    it.each(text)("%s >= %s:1", (_l, fg, bg, min) => { expect(contrastRatio(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(min); });
    it.each(nonText)("%s >= 3:1 (non-text)", (_l, fg, bg, min) => { expect(contrastRatio(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(min); });
  });
  it("contrastRatio is correct for the two reference pairs", () => { expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1); expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1); });
});

// Ratchets (M-10, M-11): the count may only go down. A physical left/right or a raw colour needs a reason on the same line (`// physical:` / `// raw colour:`).
const ROOT = join(__dirname, "..", "..");
const walk = (d: string, out: string[] = []): string[] => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== "__tests__" && f !== "node_modules") walk(p, out); } else if (/\.tsx?$/.test(f)) out.push(p); } return out; };
const sources = [...walk(join(ROOT, "app")), ...walk(join(ROOT, "src"))].filter((f) => !/src\/brand\/|src\/theme\/paper|generated/.test(f));
const lines = sources.flatMap((f) => readFileSync(f, "utf8").split("\n").map((l, i) => ({ f: relative(ROOT, f), i: i + 1, l })));
const PHYSICAL = /\b(marginLeft|marginRight|paddingLeft|paddingRight)\b|textAlign: ?"(left|right)"|\b(left|right): ?-?\d/;
const RAW_COLOUR = /["']#[0-9A-Fa-f]{3,8}["']/;
describe("ratchets", () => {
  const physical = lines.filter(({ l }) => PHYSICAL.test(l) && !/\/\/ physical:/.test(l));
  const raw = lines.filter(({ l }) => RAW_COLOUR.test(l) && !/\/\/ raw colour:/.test(l) && !/^\s*(\/\/|\*)/.test(l));
  it("physical left/right style properties never increase above the audited count", () => { expect(physical.length).toBeLessThanOrEqual(11); });
  it("raw hex colours outside the tokens never increase above the audited count", () => { expect(raw.length).toBeLessThanOrEqual(30); });
  it("the ratchet scans real files", () => { expect(sources.length).toBeGreaterThan(100); });
});

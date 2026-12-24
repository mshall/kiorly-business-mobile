/**
 * Synthetic page builders. Each returns { w, h, svg, truth } in design units (A4 at 300 dpi = 2480 x 3508).
 * truth = { lines: ground-truth text lines for OCR, regions: [{kind,x,y,w,h,...}], numbers: [...], codes: [...] }.
 * Everything drawn here is invented; no real document, person or clinic is represented.
 */
import QRCode from "qrcode";
import { rng } from "./prng.mjs";
import { bodyLines, labRows, TABLE_HEADERS, toArabicIndic, stripTashkeel } from "./corpus.mjs";
import { code128Encode, code128Svg, code128Modules } from "./barcodes.mjs";

export const FONTS = {
  latin: "Helvetica, Arial, sans-serif",
  arabic: "Geeza Pro, Arial, sans-serif",
  mono: "Courier New, Menlo, monospace",
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const text = (x, y, size, str, o = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-family="${o.font ?? FONTS.latin}" fill="${o.fill ?? "#111"}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""}${o.extra ?? ""}>${esc(str)}</text>`;
const A4 = { w: 2480, h: 3508 };
const MX = 220;
const isAr = (lang) => lang.startsWith("ar");
const fontFor = (lang) => (isAr(lang) ? FONTS.arabic : FONTS.latin);
const HEAD = {
  en: ["Sample Clinic (synthetic specimen)", "Clinical summary - fictional data"],
  fr: ["Clinique Exemple (spécimen synthétique)", "Résumé clinique - données fictives"],
  es: ["Clínica de Ejemplo (espécimen sintético)", "Resumen clínico - datos ficticios"],
  ar: ["عِيَادَةٌ تَجْرِيبِيَّةٌ (عَيِّنَةٌ اصْطِنَاعِيَّةٌ)", "مُلَخَّصٌ طِبِّيٌّ - بَيَانَاتٌ خَيَالِيَّةٌ"],
};
const baseLang = (l) => (l.startsWith("ar") ? "ar" : l);

function bodyBlock(lang, n, seed, y0, size, o = {}) {
  const lines = bodyLines(lang, n, seed, isAr(lang) ? 78 : 92);
  const lh = Math.round(size * 1.55);
  let svg = "";
  lines.forEach((ln, i) => {
    const y = y0 + i * lh;
    svg += isAr(lang) ? text(A4.w - MX, y, size + 2, ln, { font: FONTS.arabic, anchor: "end", fill: o.fill }) : text(MX, y, size, ln, { fill: o.fill });
  });
  return { svg, lines, region: { kind: "text", x: MX, y: y0 - size, w: A4.w - 2 * MX, h: lines.length * lh + size / 2 } };
}

export function prosePage(lang, seed, { lowContrast = false, bodySize = 40 } = {}) {
  const plainAr = lang === "ar-plain" || lang === "ar-mixed";
  const head = plainAr ? HEAD.ar.map(stripTashkeel) : HEAD[baseLang(lang)];
  const ar = isAr(lang);
  let svg = "";
  const lines = [];
  svg += ar ? text(A4.w - MX, 250, 64, head[0], { font: FONTS.arabic, anchor: "end", weight: "bold" }) : text(MX, 250, 64, head[0], { weight: "bold" });
  svg += ar ? text(A4.w - MX, 340, 46, head[1], { font: FONTS.arabic, anchor: "end" }) : text(MX, 340, 46, head[1]);
  svg += `<line x1="${MX}" y1="380" x2="${A4.w - MX}" y2="380" stroke="#222" stroke-width="3"/>`;
  lines.push(head[0], head[1]);
  const n = Math.floor((A4.h - 480 - 260) / Math.round(bodySize * 1.55));
  const fill = lowContrast ? "#a8a396" : undefined;
  const b = bodyBlock(lang, n, seed, 470, bodySize, { fill });
  svg += b.svg;
  lines.push(...b.lines);
  const bg = lowContrast ? `<rect width="${A4.w}" height="${A4.h}" fill="#efe9d6"/>` : "";
  return { ...A4, svg: bg + svg, truth: { lines, regions: [b.region] } };
}

export function tablePage(lang, seed) {
  const ar = lang === "ar";
  const plainT = (x) => (ar ? stripTashkeel(x) : x);
  const rows = labRows(lang, seed).map((rw) => ({ ...rw, name: plainT(rw.name) }));
  const hdr = TABLE_HEADERS[lang].map(plainT);
  const font = fontFor(lang);
  const cols = ar ? [2260, 1700, 1380, 1060, 620] : [220, 1100, 1450, 1800, 2260];
  // columns: name, result, unit, range, flag ; positions are left edges (ltr) or right edges (rtl)
  const fs = 36, rh = 74, y0 = 620;
  const h0 = plainT(ar ? HEAD.ar[0] : HEAD[lang][0]), h1 = plainT(ar ? HEAD.ar[1] : HEAD[lang][1]);
  let svg = ar ? text(A4.w - MX, 250, 64, h0, { font: FONTS.arabic, anchor: "end", weight: "bold" }) : text(MX, 250, 64, h0, { weight: "bold" });
  svg += ar ? text(A4.w - MX, 340, 46, h1, { font: FONTS.arabic, anchor: "end" }) : text(MX, 340, 46, h1);
  const lines = [h0, h1];
  svg += `<rect x="${MX}" y="${y0 - 62}" width="${A4.w - 2 * MX}" height="${rh}" fill="#dfe6ec"/>`;
  const cell = (ci, y, str, o = {}) => {
    const mono = ci > 0 && ci < 4;
    const f = ar && ci === 0 ? FONTS.arabic : FONTS.latin;
    const anchor = ar ? "end" : "start";
    return text(cols[ci], y, o.size ?? fs, str, { font: f, anchor, weight: o.weight, fill: o.fill });
  };
  hdr.forEach((h, ci) => { svg += cell(ci, y0 - 12, h, { weight: "bold" }); });
  lines.push(hdr.join(" "));
  const numbers = [];
  rows.forEach((row, i) => {
    const y = y0 + (i + 1) * rh;
    if (i % 2 === 1) svg += `<rect x="${MX}" y="${y - 52}" width="${A4.w - 2 * MX}" height="${rh}" fill="#f4f6f8"/>`;
    svg += cell(0, y, row.name);
    svg += cell(1, y, row.result, { weight: row.flag ? "bold" : undefined, fill: row.flag ? "#8a1c1c" : undefined });
    svg += cell(2, y, row.unit);
    svg += cell(3, y, row.range);
    if (row.flag) svg += cell(4, y, row.flag, { weight: "bold", fill: "#8a1c1c" });
    lines.push(`${row.name} ${row.result} ${row.unit} ${row.range} ${row.flag}`.trim());
    numbers.push(row.result, ...row.range.split(" - "));
  });
  const endY = y0 + (rows.length + 1) * rh;
  svg += `<line x1="${MX}" y1="${endY - 44}" x2="${A4.w - MX}" y2="${endY - 44}" stroke="#222" stroke-width="3"/>`;
  // small print footer: 25 px text, about 6 pt at 300 dpi
  const foot = {
    en: ["Reference ranges are synthetic and for benchmark purposes only.", "H = above range, L = below range. Values are invented."],
    fr: ["Les valeurs de référence sont synthétiques, à usage de test uniquement.", "H = au-dessus, L = en dessous. Valeurs inventées."],
    es: ["Los rangos de referencia son sintéticos y solo para pruebas.", "H = por encima, L = por debajo. Valores inventados."],
    ar: ["الْمَدَيَاتُ الْمَرْجِعِيَّةُ اصْطِنَاعِيَّةٌ وَلِأَغْرَاضِ الِاخْتِبَارِ فَقَطْ.", "H = أَعْلَى مِنَ الْمَدَى، L = أَدْنَى. الْقِيَمُ مُخْتَرَعَةٌ."],
  }[lang];
  foot.map(plainT).forEach((f, i) => { svg += ar ? text(A4.w - MX, endY + 20 + i * 44, 26, f, { font: FONTS.arabic, anchor: "end", fill: "#333" }) : text(MX, endY + 20 + i * 44, 25, f, { fill: "#333" }); lines.push(f); });
  return {
    ...A4, svg,
    truth: {
      lines, numbers,
      regions: [
        { kind: "table", x: MX, y: y0 - 62, w: A4.w - 2 * MX, h: (rows.length + 1) * rh + 20 },
        { kind: "smalltext", x: MX, y: endY, w: A4.w - 2 * MX, h: 130 },
      ],
    },
  };
}

function scribble(r, x0, y0, w, h, loops, stroke, sw) {
  // smooth random pen path through jittered points (Catmull-Rom to Bezier)
  const pts = [];
  const n = loops * 3 + 2;
  for (let i = 0; i < n; i++) pts.push([x0 + (w * i) / (n - 1), y0 + h * (0.5 + (i % 2 ? -0.5 : 0.5) * r.range(0.3, 1)) ]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}, ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

export function handwritingPage(seed) {
  const r = rng(seed);
  let svg = text(MX, 250, 64, "Prescription (synthetic specimen)", { weight: "bold" }) + `<line x1="${MX}" y1="300" x2="${A4.w - MX}" y2="300" stroke="#222" stroke-width="3"/>`;
  svg += text(MX, 400, 40, "Rx  Patient: ______________   Date: ____ / ____ / ______");
  const regions = [];
  const y0 = 560, lh = 150;
  for (let i = 0; i < 16; i++) {
    const y = y0 + i * lh;
    svg += `<line x1="${MX}" y1="${y + 40}" x2="${A4.w - MX}" y2="${y + 40}" stroke="#9fb3c8" stroke-width="2"/>`;
    let x = MX + 30;
    const words = 3 + r.int(4);
    for (let wi = 0; wi < words && x < A4.w - MX - 300; wi++) {
      const ww = r.range(160, 460);
      svg += scribble(r, x, y - 55, ww, 90, 2 + r.int(4), "#1b2a78", r.range(4, 6.5));
      x += ww + r.range(60, 110);
    }
  }
  regions.push({ kind: "handwriting", x: MX, y: y0 - 90, w: A4.w - 2 * MX, h: 16 * lh });
  return { ...A4, svg, truth: { lines: ["Prescription (synthetic specimen)"], regions } };
}

export function stampsPage(seed) {
  const r = rng(seed);
  const lang = "en";
  const b = bodyBlock(lang, 16, seed, 520, 40);
  let svg = text(MX, 250, 64, HEAD.en[0], { weight: "bold" }) + text(MX, 340, 46, HEAD.en[1]) + `<line x1="${MX}" y1="380" x2="${A4.w - MX}" y2="380" stroke="#222" stroke-width="3"/>` + b.svg;
  const regions = [b.region];
  const lines = [HEAD.en[0], HEAD.en[1], ...b.lines];
  // highlighter over body lines 3-4
  svg += `<rect x="${MX - 10}" y="${520 + 2 * 62 - 36}" width="1500" height="124" fill="#ffe600" opacity="0.42"/>`;
  regions.push({ kind: "annotation", x: MX - 10, y: 520 + 2 * 62 - 36, w: 1500, h: 124 });
  // round stamp with ring text
  const sx = 640, sy = 1960, R = 250;
  svg += `<g transform="rotate(-17 ${sx} ${sy})" opacity="0.8" fill="none" stroke="#c1272d">
    <circle cx="${sx}" cy="${sy}" r="${R}" stroke-width="10"/><circle cx="${sx}" cy="${sy}" r="${R - 26}" stroke-width="4"/>
    <path id="ring" d="M ${sx - R + 62} ${sy} a ${R - 62} ${R - 62} 0 1 1 ${2 * (R - 62)} 0 a ${R - 62} ${R - 62} 0 1 1 ${-2 * (R - 62)} 0" stroke="none"/>
    <text font-family="${FONTS.latin}" font-size="44" font-weight="bold" fill="#c1272d" stroke="none" letter-spacing="6"><textPath href="#ring" startOffset="0">SAMPLE CLINIC * SPECIMEN * VERIFIED * </textPath></text>
    <text x="${sx}" y="${sy + 14}" font-family="${FONTS.latin}" font-size="64" font-weight="bold" fill="#c1272d" stroke="none" text-anchor="middle">APPROVED</text>
    <line x1="${sx - 150}" y1="${sy + 50}" x2="${sx + 150}" y2="${sy + 50}" stroke-width="5"/></g>`;
  regions.push({ kind: "stamp", x: sx - R, y: sy - R, w: 2 * R, h: 2 * R });
  // rectangular blue stamp
  svg += `<g transform="rotate(6 1700 1900)" opacity="0.78" fill="none" stroke="#1f4fa8"><rect x="1300" y="1800" width="760" height="230" stroke-width="9"/><text x="1680" y="1935" font-family="${FONTS.latin}" font-size="92" font-weight="bold" fill="#1f4fa8" stroke="none" text-anchor="middle">RECEIVED</text></g>`;
  regions.push({ kind: "stamp", x: 1290, y: 1790, w: 780, h: 250 });
  // signatures and ink marks
  svg += scribble(r, 1350, 2650, 700, 190, 5, "#0d3b9e", 6) + scribble(r, 1380, 2700, 560, 90, 3, "#0d3b9e", 4);
  svg += `<line x1="1250" y1="2870" x2="2250" y2="2870" stroke="#222" stroke-width="3"/>` + text(1250, 2930, 34, "Signature of treating physician (synthetic)");
  lines.push("Signature of treating physician (synthetic)");
  regions.push({ kind: "signature", x: 1250, y: 2560, w: 1000, h: 330 });
  svg += `<ellipse cx="900" cy="640" rx="360" ry="62" fill="none" stroke="#d81b60" stroke-width="7" transform="rotate(-2 900 640)"/>`;
  regions.push({ kind: "annotation", x: 520, y: 560, w: 760, h: 150 });
  return { ...A4, svg, truth: { lines, regions } };
}

function qrSvg(payload, x, y, mod) {
  const q = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const n = q.modules.size, d = q.modules.data;
  let svg = `<rect x="${x}" y="${y}" width="${(n + 8) * mod}" height="${(n + 8) * mod}" fill="#fff"/>`;
  for (let row = 0; row < n; row++) {
    let c = 0;
    while (c < n) {
      if (!d[row * n + c]) { c++; continue; }
      let e = c;
      while (e < n && d[row * n + e]) e++;
      svg += `<rect x="${x + (c + 4) * mod}" y="${y + (row + 4) * mod}" width="${(e - c) * mod}" height="${mod}" fill="#000"/>`;
      c = e;
    }
  }
  return { svg, size: (n + 8) * mod, modules: n };
}

export function codesPage(seed) {
  const r = rng(seed);
  let svg = text(MX, 250, 64, "Specimen label sheet (synthetic)", { weight: "bold" }) + `<line x1="${MX}" y1="300" x2="${A4.w - MX}" y2="300" stroke="#222" stroke-width="3"/>`;
  const lines = ["Specimen label sheet (synthetic)"];
  const regions = [], codes = [];
  let y = 400;
  for (const mod of [10, 6, 3.5]) {
    const payload = `KIORLY-SYNTH-${String(r.int(99999)).padStart(5, "0")}|batch${r.int(90) + 10}`;
    const q = qrSvg(payload, MX, y, mod);
    svg += q.svg;
    svg += text(MX + q.size + 60, y + 90, 40, `QR module ${mod} px at 300 dpi`);
    lines.push(`QR module ${mod} px at 300 dpi`);
    codes.push({ type: "qr", payload, region: regions.length });
    regions.push({ kind: "qr", x: MX, y, w: q.size, h: q.size, module: mod });
    y += q.size + 70;
  }
  const lots = [{ txt: `LOT-${r.int(9000) + 1000}-A9Q`, mw: 4 }, { txt: `RX-${r.int(900000) + 100000}`, mw: 3 }, { txt: `SPEC${r.int(9000) + 1000}B`, mw: 2 }];
  for (const l of lots) {
    const vals = code128Encode(l.txt);
    const bars = code128Svg(vals, MX + 40, y + 40, l.mw, 200);
    svg += `<rect x="${MX}" y="${y}" width="${bars.width + 80 + 14 * l.mw}" height="300" fill="#fff"/>` + bars.svg + text(MX + 40, y + 285, 36, l.txt, { font: FONTS.mono });
    lines.push(l.txt);
    codes.push({ type: "code128", payload: l.txt, region: regions.length });
    regions.push({ kind: "barcode", x: MX + 40, y: y + 40, w: bars.width + 14 * l.mw, h: 200, module: l.mw });
    y += 330;
  }
  const gs1 = "0106141419999962" + "17271231";
  const gv = code128Encode(gs1, { gs1: true });
  const gb = code128Svg(gv, MX + 40, y + 40, 3, 200);
  svg += `<rect x="${MX}" y="${y}" width="${gb.width + 120}" height="300" fill="#fff"/>` + gb.svg + text(MX + 40, y + 285, 36, "(01) 06141419999962 (17) 271231", { font: FONTS.mono });
  lines.push("(01) 06141419999962 (17) 271231");
  codes.push({ type: "gs1-128", payload: gs1, region: regions.length });
  regions.push({ kind: "barcode", x: MX + 40, y: y + 40, w: gb.width, h: 200, module: 3 });
  return { ...A4, svg, truth: { lines, regions, codes } };
}

export function idCardPage(seed) {
  const r = rng(seed);
  const W = 2480, H = 1565;
  let svg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e4f3ef"/><stop offset="1" stop-color="#cfe3f5"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`;
  // guilloche: families of fine sine lines (1 px) and concentric rosettes
  for (let k = 0; k < 46; k++) {
    let d = "";
    for (let x = 0; x <= W; x += 20) d += `${x ? "L" : "M"}${x} ${(120 + k * 9 + 34 * Math.sin(x / 130 + k * 0.28) + 18 * Math.sin(x / 47 + k * 0.5)).toFixed(1)} `;
    svg += `<path d="${d}" fill="none" stroke="${k % 2 ? "#2b8f86" : "#3a6fb0"}" stroke-width="1.1" opacity="0.42"/>`;
  }
  for (let k = 1; k < 34; k++) svg += `<circle cx="1900" cy="640" r="${k * 8}" fill="none" stroke="#1b7a6e" stroke-width="1" opacity="0.38"/>`;
  // microtext strip (about 8 px glyphs)
  const micro = "KIORLY SPECIMEN ID NOT VALID ";
  for (let m = 0; m < 3; m++) svg += text(60, 74 + m * 11, 9, micro.repeat(70), { fill: "#1a4d63" });
  const regions = [
    { kind: "finepattern", x: 0, y: 100, w: W, h: 520 },
    { kind: "microtext", x: 60, y: 60, w: W - 120, h: 36 },
  ];
  // portrait placeholder
  svg += `<rect x="120" y="250" width="560" height="720" fill="#9fb2c4"/><ellipse cx="400" cy="520" rx="150" ry="190" fill="#c9a98f"/><path d="M130 970 C 160 770, 640 770, 670 970 Z" fill="#41576e"/>`;
  for (let i = 0; i < 60; i++) svg += `<line x1="${120 + r.int(560)}" y1="${250 + r.int(720)}" x2="${120 + r.int(560)}" y2="${250 + r.int(720)}" stroke="#ffffff" stroke-width="1" opacity="0.15"/>`;
  regions.push({ kind: "photo", x: 120, y: 250, w: 560, h: 720 });
  const f = [["SURNAME", "SAMPLE"], ["GIVEN NAMES", "PERSON TEST"], ["DATE OF BIRTH", "01.01.1990"], ["DOCUMENT NO.", "SPECIMEN-000123"]];
  const lines = [];
  f.forEach(([k, v], i) => { svg += text(780, 330 + i * 150, 34, k, { fill: "#3b4a57" }) + text(780, 385 + i * 150, 58, v, { weight: "bold" }); lines.push(k, v); });
  regions.push({ kind: "text", x: 770, y: 290, w: 1400, h: 640 });
  const mrz = ["IDUTOSAMPLE00001<<<<<<<<<<<<<<<", "9001014M3012319UTO<<<<<<<<<<<6", "SAMPLE<<PERSON<<<<<<<<<<<<<<<<"];
  svg += `<rect x="60" y="1080" width="${W - 120}" height="400" fill="#f4f6f4"/>`;
  mrz.forEach((m, i) => { svg += text(120, 1190 + i * 125, 92, m, { font: FONTS.mono, weight: "bold", spacing: 4 }); lines.push(m); });
  regions.push({ kind: "mrz", x: 60, y: 1080, w: W - 120, h: 400 });
  return { w: W, h: H, svg, truth: { lines, regions } };
}

/** Catalogue of content types. `cls` is the generator's content class (ground truth for the classifier check). */
export const CONTENT = {
  "en-text": { build: (s) => prosePage("en", s), ocr: "eng", cls: "TEXT" },
  "fr-text": { build: (s) => prosePage("fr", s), ocr: "fra", cls: "TEXT" },
  "es-text": { build: (s) => prosePage("es", s), ocr: "spa", cls: "TEXT" },
  "ar-text": { build: (s) => prosePage("ar", s), ocr: "ara", cls: "TEXT" },
  "ar-plain": { build: (s) => prosePage("ar-plain", s), ocr: "ara", cls: "TEXT" },
  "ar-mixed": { build: (s) => prosePage("ar-mixed", s), ocr: "ara+eng", cls: "TEXT" },
  "en-lowcontrast": { build: (s) => prosePage("en", s, { lowContrast: true }), ocr: "eng", cls: "TEXT" },
  "table-en": { build: (s) => tablePage("en", s), ocr: "eng", cls: "DENSE" },
  "table-fr": { build: (s) => tablePage("fr", s), ocr: "fra", cls: "DENSE" },
  "table-es": { build: (s) => tablePage("es", s), ocr: "spa", cls: "DENSE" },
  "table-ar": { build: (s) => tablePage("ar", s), ocr: "ara+eng", cls: "DENSE" },
  handwriting: { build: (s) => handwritingPage(s), ocr: null, cls: "COLOUR" },
  "stamps-colour": { build: (s) => stampsPage(s), ocr: "eng", cls: "COLOUR" },
  codes: { build: (s) => codesPage(s), ocr: "eng", cls: "DENSE" },
  "id-card": { build: (s) => idCardPage(s), ocr: "eng", cls: "IDENTITY" },
};
export { code128Modules, toArabicIndic };

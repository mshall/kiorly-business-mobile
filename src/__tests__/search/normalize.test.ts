import { normalizeText, tokenize, toAsciiDigits, digitsOnly, foldArabicLetters, stripArabicArticle, ARABIC_LETTER_MAP, SEPARATOR_RE_FALLBACK, SEPARATOR_RE_PROPS } from "../../../packages/search/src";

// ORACLE: pairs produced by `normalizeArabicName` of @kiorly/patient-identity 0.6.0 (the identity engine's fold) for inputs without the
// engine-only rules (joining "عبد ال..." and honorific stripping, which are identity concerns, not search concerns).
const IDENTITY_ORACLE: ReadonlyArray<readonly [string, string]> = [
  ["أحمد", "احمد"], ["إبراهيم", "ابراهيم"], ["آمنة", "امنه"], ["ٱلله", "الله"], ["مصطفى", "مصطفي"], ["فاطمة", "فاطمه"],
  ["محمّد", "محمد"], ["مُحَمَّد", "محمد"], ["مــحمد", "محمد"], ["ؤمن", "ومن"], ["مسئول", "مسيول"], ["رئيس", "رييس"],
  ["ی", "ي"], ["کریم", "كريم"], ["هاجر", "هاجر"], ["علي  حسن", "علي حسن"], ["الدكتور احمد", "الدكتور احمد"],
  ["فاطمة الزهراء", "فاطمه الزهراء"], ["ہند", "هند"], ["ھدی", "هدي"],
];

describe("oracle: identity-engine Arabic fold", () => {
  test.each(IDENTITY_ORACLE)("%s -> %s", (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });
  test("every oracle map entry is present with the same target", () => {
    const oracle: Record<string, string> = { "\u0623": "\u0627", "\u0625": "\u0627", "\u0622": "\u0627", "\u0671": "\u0627", "\u0649": "\u064A", "\u06CC": "\u064A", "\u06D0": "\u064A", "\u0629": "\u0647", "\u06C1": "\u0647", "\u06BE": "\u0647", "\u0624": "\u0648", "\u0626": "\u064A", "\u06A9": "\u0643" };
    for (const [k, v] of Object.entries(oracle)) expect(ARABIC_LETTER_MAP[k]).toBe(v);
  });
});

describe("oracle: identity-engine digits", () => {
  // `toAsciiDigits("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹ab")` = "01234567890123456789ab"; `stripNonDigits("+٢٠ ١٠٠-۱۲۳")` = "20100123".
  test("Arabic-Indic and Persian digits", () => {
    expect(toAsciiDigits("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹ab")).toBe("01234567890123456789ab");
    expect(digitsOnly("+٢٠ ١٠٠-۱۲۳")).toBe("20100123");
  });
  test("fullwidth digits and the Arabic thousands separator", () => {
    expect(toAsciiDigits("１２３")).toBe("123");
    expect(toAsciiDigits("١٬٢٣٤")).toBe("1234");
  });
});

describe("Arabic variants and marks", () => {
  test("alef and hamza forms collapse", () => {
    for (const v of ["أمين", "إمين", "آمين", "ٱمين", "امين"]) expect(normalizeText(v)).toBe("امين");
  });
  test("ya, alef maqsura and Persian ya collapse; ta marbuta folds to ha", () => {
    expect(normalizeText("على")).toBe(normalizeText("علي"));
    expect(normalizeText("علی")).toBe(normalizeText("علي"));
    expect(normalizeText("مدرسة")).toBe(normalizeText("مدرسه"));
  });
  test("diacritics, tatweel and Quranic marks are removed", () => {
    expect(normalizeText("مُحَمَّدٌ")).toBe("محمد");
    expect(normalizeText("مـــحـــمـــد")).toBe("محمد");
    expect(normalizeText("بِسْمِ")).toBe("بسم");
  });
  test("lam-alef ligature (presentation form) becomes two letters", () => {
    expect(normalizeText("\uFEFB")).toBe("\u0644\u0627");
  });
  test("EXTRA variants beyond the oracle", () => {
    expect(normalizeText("ۀ")).toBe("ه");
    expect(normalizeText("ے")).toBe("ي");
  });
  test("foldArabicLetters leaves other characters alone", () => {
    expect(foldArabicLetters("Ahmed أحمد 12")).toBe("Ahmed احمد 12");
  });
  test("digit scripts inside Arabic text become ASCII", () => {
    expect(normalizeText("غرفة ١٢")).toBe("غرفه 12");
    expect(tokenize("رقم ۱۲۳")).toEqual(["رقم", "123"]);
  });
});

describe("Latin (en, fr, es)", () => {
  test("case and accents", () => {
    expect(normalizeText("José Núñez")).toBe("jose nunez");
    expect(normalizeText("Hélène Müller")).toBe("helene muller");
    expect(normalizeText("François Çelik")).toBe("francois celik");
    expect(normalizeText("Ångström ŁÓDŹ")).toBe("angstrom lodz");
  });
  test("ligatures and special letters", () => {
    expect(normalizeText("Straße")).toBe("strasse");
    expect(normalizeText("cœur")).toBe("coeur");
    expect(normalizeText("Æther Øre")).toBe("aether ore");
  });
  test("apostrophes are deleted, hyphens and punctuation separate", () => {
    expect(normalizeText("O'Brien")).toBe("obrien");
    expect(normalizeText("O’Brien")).toBe("obrien");
    expect(normalizeText("Jean-Pierre, M.D.")).toBe("jean pierre m d");
  });
  test("decomposed and composed accents agree", () => {
    expect(normalizeText("Jose\u0301")).toBe(normalizeText("José"));
  });
  test("Turkish dotted capital I does not leave a stray mark", () => {
    expect(normalizeText("İzmir")).toBe("izmir");
  });
});

describe("mixed script", () => {
  test("Arabic next to Latin is split into two tokens", () => {
    expect(tokenize("محمدAhmed")).toEqual(["محمد", "ahmed"]);
    expect(tokenize("Ahmedمحمد")).toEqual(["ahmed", "محمد"]);
  });
  test("splitting can be turned off", () => {
    expect(tokenize("محمدAhmed", { splitScripts: false })).toEqual(["محمدahmed"]);
  });
  test("identifiers keep letters and digits together", () => {
    expect(tokenize("MRN-0042 رقم ٠٠٤٢")).toEqual(["mrn", "0042", "رقم", "0042"]);
    expect(tokenize("Panadol500")).toEqual(["panadol500"]);
  });
  test("a bilingual name field yields both scripts", () => {
    expect(tokenize("أحمد (Ahmed) المصري")).toEqual(["احمد", "ahmed", "المصري"]);
  });
  test("other scripts survive (not silently dropped)", () => {
    expect(tokenize("Иван Петров")).toEqual(["иван", "петров"]);
  });
});

describe("article stripping (opt-in)", () => {
  test("off by default, on when asked, short tokens untouched", () => {
    expect(tokenize("الدكتور")).toEqual(["الدكتور"]);
    expect(tokenize("الدكتور", { stripArabicArticle: true })).toEqual(["دكتور"]);
    expect(stripArabicArticle("الي")).toBe("الي");
    expect(stripArabicArticle("ال")).toBe("ال");
  });
});

describe("properties", () => {
  const samples = ["أحمد محمّد", "José Núñez", "MRN-0042", "  spaced   out  ", "محمدAhmed ١٢٣", "", "!!!", "العيادة  ٣", "O'Brien-Smith", "Иван"];
  test("idempotent", () => {
    for (const s of samples) { const once = normalizeText(s); expect(normalizeText(once)).toBe(once); }
  });
  test("empty and punctuation-only input give no tokens", () => {
    expect(tokenize("")).toEqual([]);
    expect(tokenize("  !!! ... ")).toEqual([]);
  });
  test("input length and token count are bounded", () => {
    expect(normalizeText("a".repeat(10_000)).length).toBe(256);
    expect(normalizeText("a".repeat(10_000), { maxInputLength: 10 }).length).toBe(10);
    expect(tokenize(Array.from({ length: 40 }, (_, i) => `w${i}`).join(" ")).length).toBe(16);
    expect(tokenize("a b c d", { maxTokens: 2 })).toEqual(["a", "b"]);
  });
  test("no catastrophic cost on adversarial input", () => {
    const t = Date.now();
    normalizeText("\u064B".repeat(100_000) + "x".repeat(100_000));
    expect(Date.now() - t).toBeLessThan(1000);
  });
  test("the explicit-range separator class agrees with the unicode-property class on ar, en, fr, es text", () => {
    const corpus = [...samples, "Hélène Müller Çelik Ñandú", "ÀÉÎÕÜ àéîõü", "مُحَمَّد ٣ ۴ ء ئ ؤ ة ى", "a_b/c\\d.e,f;g:h?i!j(k)l[m]n{o}p"].map((s) => s.normalize("NFKC"));
    if (!SEPARATOR_RE_PROPS) return; // engine without property escapes: the fallback IS the class
    for (const s of corpus) expect(s.replace(SEPARATOR_RE_FALLBACK, " ")).toBe(s.replace(SEPARATOR_RE_PROPS, " "));
  });
});

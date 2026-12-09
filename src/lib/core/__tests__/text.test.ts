import { describe, it, expect } from "vitest";
import { dateUnitSuffix, formatViewsNumber, isUnitGap, resolveUnitGap, unitSeparator } from "../text";
import { LOCALE_PATTERNS } from "../locale";
import { DEFAULT_SETTINGS, VIEWS_DECIMALS_OFF, type ViewsSettings } from "../settings";

/**
 * Pure-logic tests for `formatViewsNumber` — no DOM, no jsdom. Validates the round/truncate
 * policies and suffix application against the ViewsSettings shape, plus the locale-aware
 * number parsing (de: "." = grouping / "," = decimal; en: "," = grouping / "." = decimal)
 * and the locale-aware decimal separator of the formatted output.
 */
describe("formatViewsNumber", () => {
    const vcfg: ViewsSettings = {
        roundMode: "round",
        decimals: 1,
        suffixes: { k: "k", M: "M", B: "B", T: "T" },
    };

    it("formats thousands with k suffix (de output separator)", () => {
        expect(formatViewsNumber("1234", "", vcfg)).toBe("1,2k");
    });

    it("formats millions with M suffix", () => {
        expect(formatViewsNumber("1100000", "", vcfg)).toBe("1,1M");
    });

    it("honors YT-supplied Mio. unit (German)", () => {
        expect(formatViewsNumber("1,1", "Mio.", vcfg)).toBe("1,1M");
    });

    it("honors YT-supplied Tsd. unit (German)", () => {
        expect(formatViewsNumber("12", "Tsd.", vcfg)).toBe("12k");
    });

    it("truncate mode floors instead of rounding", () => {
        expect(formatViewsNumber("1299", "", { ...vcfg, roundMode: "truncate" })).toBe("1,2k");
    });

    it("decimals=0 drops fractional part", () => {
        expect(formatViewsNumber("1234", "", { ...vcfg, decimals: 0 })).toBe("1k");
    });

    it("returns null when shortening is off (decimals = -1)", () => {
        expect(formatViewsNumber("1234", "", { ...vcfg, decimals: VIEWS_DECIMALS_OFF })).toBeNull();
    });

    it("returns raw rounded number below 1000", () => {
        expect(formatViewsNumber("42", "", vcfg)).toBe("42");
    });

    it("returns null for non-numeric input", () => {
        expect(formatViewsNumber("abc", "", vcfg)).toBeNull();
    });

    it("uses custom suffixes", () => {
        expect(formatViewsNumber("1234", "", { ...vcfg, suffixes: { k: "K", M: "M", B: "B", T: "T" } })).toBe("1,2K");
    });

    it("en: parses dot-decimal with M unit (1.5M stays 1.5M, not 15M)", () => {
        expect(formatViewsNumber("1.5", "M", vcfg, "en")).toBe("1.5M");
    });

    it("en: parses comma-grouped bare number (294,234 → 294.2k, not 294)", () => {
        expect(formatViewsNumber("294,234", "", vcfg, "en")).toBe("294.2k");
    });

    it("en: parses multiple comma groups (1,234,567 → 1.2M)", () => {
        expect(formatViewsNumber("1,234,567", "", vcfg, "en")).toBe("1.2M");
    });

    it("en: uses dot as output decimal separator", () => {
        expect(formatViewsNumber("1234", "", vcfg, "en")).toBe("1.2k");
    });

    it("de: parses dot-grouped number (270.417 → 270,4k)", () => {
        expect(formatViewsNumber("270.417", "", vcfg, "de")).toBe("270,4k");
    });

    it("en: honors YT-supplied K unit", () => {
        expect(formatViewsNumber("12", "K", vcfg, "en")).toBe("12k");
    });

    it("en: honors the B unit", () => {
        expect(formatViewsNumber("1.2", "B", vcfg, "en")).toBe("1.2B");
    });

    it("en: accepts a lowercase b unit", () => {
        expect(formatViewsNumber("1.5", "b", vcfg, "en")).toBe("1.5B");
    });

    it("de: honors the Mrd. unit", () => {
        expect(formatViewsNumber("1,2", "Mrd.", vcfg, "de")).toBe("1,2B");
    });

    it("de: does not confuse Mrd. with the M unit", () => {
        expect(formatViewsNumber("1", "Mrd.", vcfg, "de")).toBe("1B");
        expect(formatViewsNumber("1", "Mio.", vcfg, "de")).toBe("1M");
    });

    it("locale view regexes capture billion units", () => {
        expect("1.2B views".match(LOCALE_PATTERNS.en.views.regex)?.[2]).toBe("B");
        expect("1,2 Mrd. Aufrufe".match(LOCALE_PATTERNS.de.views.regex)?.[2]).toBe("Mrd.");
    });
});

describe("dateUnitSuffix", () => {
    const formats = {
        ...DEFAULT_SETTINGS.textShorten.dateFormats,
        days: "T",
        daysPlural: "Tage",
    };

    it("uses the singular for exactly 1", () => {
        expect(dateUnitSuffix(formats, "days", 1)).toBe("T");
    });

    it("uses the plural for 0 and >1", () => {
        expect(dateUnitSuffix(formats, "days", 0)).toBe("Tage");
        expect(dateUnitSuffix(formats, "days", 12)).toBe("Tage");
    });

    it("falls back to the singular when the plural is empty", () => {
        expect(dateUnitSuffix({ ...formats, daysPlural: "" }, "days", 5)).toBe("T");
    });
});

describe("unit gap helpers", () => {
    it("separates none from whitespace/custom", () => {
        expect(unitSeparator("none")).toBe("");
        expect(unitSeparator("whitespace")).toBe(" ");
        expect(unitSeparator("custom")).toBe(" ");
    });

    it("accepts only known gap values", () => {
        expect(isUnitGap("whitespace")).toBe(true);
        expect(isUnitGap("custom")).toBe(true);
        expect(isUnitGap("12px")).toBe(false);
        expect(isUnitGap("")).toBe(false);
        expect(isUnitGap(undefined)).toBe(false);
    });

    it("resolves custom/legacy gaps to a clamped pixel value", () => {
        expect(resolveUnitGap("custom", 7)).toEqual({ mode: "custom", px: 7 });
        expect(resolveUnitGap("custom", "junk")).toEqual({ mode: "custom", px: 4 });
        expect(resolveUnitGap("custom", 99)).toEqual({ mode: "custom", px: 32 });
        expect(resolveUnitGap("12px", undefined)).toEqual({ mode: "custom", px: 12 });
        expect(resolveUnitGap("none", 7)).toEqual({ mode: "none", px: 7 });
        expect(resolveUnitGap("garbage", 7)).toEqual({ mode: "whitespace", px: 7 });
    });
});

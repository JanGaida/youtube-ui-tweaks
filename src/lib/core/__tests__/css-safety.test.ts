import { describe, expect, it } from "vitest";
import {
    MASTHEAD_SEARCH_WIDTH_PCT_DEFAULT,
    MASTHEAD_SEARCH_WIDTH_PCT_MAX,
    MASTHEAD_SEARCH_WIDTH_PCT_MIN,
    META_ICON_SIZE_EM_DEFAULT,
    META_ICON_SIZE_EM_MAX,
    META_ICON_SIZE_EM_MIN,
    TITLE_MAX_LINES_DEFAULT,
    TITLE_MAX_LINES_MAX,
    TITLE_MAX_LINES_MIN,
    normalizeAlign,
    normalizeEm,
    normalizeMaxLines,
    normalizePct,
} from "../css-safety";

/**
 * CSS-boundary normalizers.
 *
 * The regression contract: every value the panel can store must pass through unchanged.
 * Only hand-edited/imported junk falls back, so a valid settings file renders identical CSS.
 */

const TITLE_ALIGNS = ["start", "center", "end", "justify"] as const;
const META_ALIGNS = ["left", "center", "right", "block"] as const;

describe("css-safety", () => {
    describe("normalizeAlign", () => {
        it("passes every valid title alignment through unchanged", () => {
            for (const value of TITLE_ALIGNS) {
                expect(normalizeAlign(value, TITLE_ALIGNS, "center")).toBe(value);
            }
        });

        it("passes every valid meta alignment through unchanged", () => {
            for (const value of META_ALIGNS) {
                expect(normalizeAlign(value, META_ALIGNS, "center")).toBe(value);
            }
        });

        it("falls back for unknown values, numbers and non-strings", () => {
            expect(normalizeAlign("middle", META_ALIGNS, "center")).toBe("center");
            expect(normalizeAlign(1, META_ALIGNS, "center")).toBe("center");
            expect(normalizeAlign(undefined, TITLE_ALIGNS, "center")).toBe("center");
        });
    });

    describe("normalizeMaxLines", () => {
        it("passes every valid line count through unchanged", () => {
            for (const value of ["1", "2", "3", "4", "99"]) {
                expect(normalizeMaxLines(value)).toBe(Number(value));
            }
            for (const value of [1, 2, 3, 4, 99]) {
                expect(normalizeMaxLines(value)).toBe(value);
            }
        });

        it("clamps out-of-range and integer-rounds decimals", () => {
            expect(normalizeMaxLines("0")).toBe(TITLE_MAX_LINES_MIN);
            expect(normalizeMaxLines("1000")).toBe(TITLE_MAX_LINES_MAX);
            expect(normalizeMaxLines("2.6")).toBe(3);
        });

        it("falls back for junk", () => {
            expect(normalizeMaxLines("many")).toBe(TITLE_MAX_LINES_DEFAULT);
            expect(normalizeMaxLines(Number.NaN)).toBe(TITLE_MAX_LINES_DEFAULT);
            expect(normalizeMaxLines(undefined)).toBe(TITLE_MAX_LINES_DEFAULT);
        });
    });

    describe("normalizeEm", () => {
        it("passes valid sizes through unchanged", () => {
            expect(normalizeEm(0.5)).toBe(META_ICON_SIZE_EM_MIN);
            expect(normalizeEm(0.9)).toBe(0.9);
            expect(normalizeEm(2)).toBe(META_ICON_SIZE_EM_MAX);
        });

        it("clamps and falls back for junk", () => {
            expect(normalizeEm(0)).toBe(META_ICON_SIZE_EM_MIN);
            expect(normalizeEm(99)).toBe(META_ICON_SIZE_EM_MAX);
            expect(normalizeEm("1.2")).toBe(1.2);
            expect(normalizeEm("junk")).toBe(META_ICON_SIZE_EM_DEFAULT);
        });
    });

    describe("normalizePct", () => {
        it("passes valid widths through unchanged", () => {
            expect(normalizePct(30)).toBe(30);
            expect(normalizePct(20)).toBe(MASTHEAD_SEARCH_WIDTH_PCT_MIN);
            expect(normalizePct(80)).toBe(MASTHEAD_SEARCH_WIDTH_PCT_MAX);
        });

        it("clamps and falls back for junk", () => {
            expect(normalizePct(5)).toBe(MASTHEAD_SEARCH_WIDTH_PCT_MIN);
            expect(normalizePct(100)).toBe(MASTHEAD_SEARCH_WIDTH_PCT_MAX);
            expect(normalizePct("50")).toBe(50);
            expect(normalizePct("junk")).toBe(MASTHEAD_SEARCH_WIDTH_PCT_DEFAULT);
            expect(normalizePct(Number.POSITIVE_INFINITY)).toBe(MASTHEAD_SEARCH_WIDTH_PCT_DEFAULT);
        });
    });
});

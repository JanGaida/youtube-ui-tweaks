import { describe, it, expect } from "vitest";
import { unitGapCss } from "../features/unit-gap";

/**
 * Unit-gap CSS builder — emits one margin rule per distinct custom pixel gap so the
 * `[data-yt-tweaks-unit-gap]` span rendered by the text pass gets an exact width.
 */

interface GapSlice {
    dateGap: string;
    dateGapPx: number;
    viewsGap: string;
    viewsGapPx: number;
}

function slice(overrides: Partial<GapSlice> = {}): GapSlice {
    return {
        dateGap: "whitespace",
        dateGapPx: 4,
        viewsGap: "whitespace",
        viewsGapPx: 4,
        ...overrides,
    };
}

describe("unitGapCss", () => {
    it("returns nothing when the zone is disabled", () => {
        expect(unitGapCss(slice({ dateGap: "custom", viewsGap: "custom" }), false)).toEqual([]);
    });

    it("returns nothing for none/whitespace gaps", () => {
        expect(unitGapCss(slice())).toEqual([]);
        expect(unitGapCss(slice({ dateGap: "none", viewsGap: "none" }))).toEqual([]);
    });

    it("emits a margin rule for a custom gap", () => {
        const rules = unitGapCss(slice({ viewsGap: "custom", viewsGapPx: 6 }));
        expect(rules).toHaveLength(1);
        expect(rules[0]).toContain('[data-yt-tweaks-unit-gap="6px"]');
        expect(rules[0]).toContain("margin-inline-start: 6px !important");
    });

    it("deduplicates identical pixel gaps", () => {
        const rules = unitGapCss(slice({ dateGap: "custom", dateGapPx: 4, viewsGap: "custom", viewsGapPx: 4 }));
        expect(rules).toHaveLength(1);
    });

    it("emits one rule per distinct pixel gap", () => {
        const rules = unitGapCss(slice({ dateGap: "custom", dateGapPx: 4, viewsGap: "custom", viewsGapPx: 8 }));
        expect(rules).toHaveLength(2);
        expect(rules.some((rule) => rule.includes('[data-yt-tweaks-unit-gap="4px"]'))).toBe(true);
        expect(rules.some((rule) => rule.includes('[data-yt-tweaks-unit-gap="8px"]'))).toBe(true);
    });
});

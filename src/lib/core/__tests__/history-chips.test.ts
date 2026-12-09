// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { historyChipsFeature } from "../features/history-chips";
import type { HistoryChipsSettings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the history-chips feature — CSS rule generation + hex validation.
 *
 * Mirrors channel-chips/watch-chips (pure-CSS color override) but scoped to the history page's
 * view-model chip bar (`chip-bar-view-model` → `chip-view-model` → `.ytChipShapeChip`). Verifies
 * the CSS is emitted only when enabled, stays component-scoped, and applies the preset/custom
 * colors to active + inactive chips. Validator mirrors the sibling chip features (custom-hex
 * regex when mode === "custom").
 */
const dummyCtx: PageCtx = { page: "history", locale: "de", settings: DEFAULT_SETTINGS };

function cloneHistoryChips(): HistoryChipsSettings {
    return structuredClone(DEFAULT_SETTINGS.historyChips) as HistoryChipsSettings;
}

/** Extracts the CSS behavior (history page). */
function css(slice: HistoryChipsSettings): string[] {
    const behavior = historyChipsFeature.pages.history;
    return behavior?.css ? behavior.css(slice, dummyCtx) : [];
}

describe("history-chips feature", () => {
    // * Curated defaults (ADR 0007) ship enabled + red presets — neutralize the slice so each
    //   test states exactly the fields it asserts.
    function neutral(s: HistoryChipsSettings): HistoryChipsSettings {
        s.activeColor = "default";
        s.inactiveColor = "default";
        s.layout = "collapse";
        return s;
    }

    describe("CSS generation", () => {
        it("emits no rules when disabled", () => {
            const s = cloneHistoryChips();
            s.enabled = false;
            expect(css(s)).toEqual([]);
        });

        it("emits no rules when enabled but both colors are default", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            expect(css(s)).toEqual([]);
        });

        it("emits a bar-scoped active rule using the view-model chip", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.activeColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain('chip-bar-view-model chip-view-model[aria-selected="true"] .ytChipShapeChip');
            expect(rules[0]).toContain("chip-bar-view-model chip-view-model .ytChipShapeChip.ytChipShapeActive");
            expect(rules[0]).not.toContain("yt-chip-cloud-chip-renderer");
            expect(rules[0]).toContain("background-color:#cc0000 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits a dark-red background + white text for inactive red chips", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.inactiveColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("chip-view-model");
            expect(rules[0]).toContain("background-color:#7a1010 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits a bar-scoped inactive rule that excludes the active surface", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.inactiveColor = "blue";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("chip-bar-view-model chip-view-model .ytChipShapeChip.ytChipShapeInactive");
            expect(rules[0]).toContain(".ytChipShapeChip:not(.ytChipShapeActive)");
            expect(rules[0]).not.toContain("yt-chip-cloud-chip-renderer");
            expect(rules[0]).toContain("background-color:#001f4e !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("uses dark text for the white inactive preset", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.inactiveColor = "white";
            const rules = css(s);
            expect(rules[0]).toContain("background-color:#e5e5e5 !important");
            expect(rules[0]).toContain("color:#0f0f0f !important");
        });

        it("emits the explicit chip size override", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.chipSize = "large";
            const rules = css(s);
            expect(rules[0]).toContain("height:40px !important");
            expect(rules[0]).toContain("font-size:16px !important");
        });

        it("emits the custom chip height without touching the font size", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.chipSize = "custom";
            s.chipSizeCustom = 44;
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("height:44px !important");
            expect(rules[0]).toContain("min-height:44px !important");
            expect(rules[0]).not.toContain("font-size");
        });

        it("clamps an out-of-range custom height defensively", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.chipSize = "custom";
            s.chipSizeCustom = 999;
            expect(css(s)[0]).toContain("height:56px !important");
            s.chipSizeCustom = 3;
            expect(css(s)[0]).toContain("height:20px !important");
        });

        it("uses custom hex when mode is custom", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.activeColor = "custom";
            s.activeColorHex = "#abcdef";
            const rules = css(s);
            expect(rules[0]).toContain("background-color:#abcdef !important");
        });

        it("emits both active + inactive rules when both set", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.activeColor = "green";
            s.inactiveColor = "orange";
            const rules = css(s);
            expect(rules.length).toBe(2);
            expect(rules[0]).toContain("#007700");
            expect(rules[1]).toContain("#4e2900");
        });
    });

    describe("layout: stack", () => {
        it("wraps the view-model scroll container in place", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.layout = "stack";
            const rules = css(s);
            expect(rules.length).toBe(2);
            const joined = rules.join("\n");
            expect(joined).toContain("chip-bar-view-model { height:auto !important; }");
            expect(joined).toContain("chip-bar-view-model .ytChipBarViewModelChipBarScrollContainer");
            expect(joined).toContain("flex-wrap:wrap !important");
            expect(joined).toContain("overflow:visible !important");
            expect(joined).toContain("width:100% !important");
            expect(joined).toContain("row-gap:4px !important");
            // * The view-model bar keeps its row direction; it must not be turned into a column
            //   and must not reference the home/watch id-based structures.
            expect(joined).not.toContain("flex-direction:column");
            expect(joined).not.toContain("#chips-content");
            expect(joined).not.toContain("#container");
            expect(joined).not.toContain("#scroll-container");
        });

        it("keeps the flex default (no justify rule) for left", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "left";
            expect(css(s).join("\n")).not.toContain("justify-content");
        });

        it("centers wrapped chips", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "center";
            expect(css(s).join("\n")).toContain("justify-content:center !important");
        });

        it("right-aligns wrapped chips", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "right";
            expect(css(s).join("\n")).toContain("justify-content:flex-end !important");
        });

        it("emits color + stack rules together", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.activeColor = "red";
            s.layout = "stack";
            const rules = css(s);
            // * 1 color rule + 2 stack rules.
            expect(rules.length).toBe(3);
            expect(rules[0]).toContain("background-color:#cc0000");
            expect(rules[1]).toContain("height:auto");
        });
    });

    describe("layout: hide", () => {
        it("hides only the history filter-chip bar", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.layout = "hide";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toBe("chip-bar-view-model { display:none !important; }");
        });

        it("emits color + hide rules together", () => {
            const s = neutral(cloneHistoryChips());
            s.enabled = true;
            s.inactiveColor = "blue";
            s.layout = "hide";
            const rules = css(s);
            expect(rules.length).toBe(2);
            expect(rules[0]).toContain("#001f4e");
            expect(rules[1]).toContain("display:none");
        });
    });

    describe("validation", () => {
        it("accepts default settings", () => {
            expect(historyChipsFeature.validate!(cloneHistoryChips())).toEqual([]);
        });

        it("accepts valid custom hex when mode is custom", () => {
            const s = cloneHistoryChips();
            s.activeColor = "custom";
            s.activeColorHex = "#ff0033";
            expect(historyChipsFeature.validate!(s)).toEqual([]);
        });

        it("rejects invalid active hex when mode is custom", () => {
            const s = cloneHistoryChips();
            s.activeColor = "custom";
            s.activeColorHex = "not-a-hex";
            const errors = historyChipsFeature.validate!(s);
            expect(errors.map((e) => e.path)).toContain("historyChips.activeColorHex");
        });

        it("rejects invalid inactive hex when mode is custom", () => {
            const s = cloneHistoryChips();
            s.inactiveColor = "custom";
            s.inactiveColorHex = "#xyz";
            const errors = historyChipsFeature.validate!(s);
            expect(errors.map((e) => e.path)).toContain("historyChips.inactiveColorHex");
        });

        it("accepts #rrggbbaa 8-digit hex", () => {
            const s = cloneHistoryChips();
            s.activeColor = "custom";
            s.activeColorHex = "#ff003380";
            expect(historyChipsFeature.validate!(s)).toEqual([]);
        });
    });

    describe("uniform scope", () => {
        it("uses the shared uniform slice while chipSettings.mode is uniform", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "green";
            settings.chipSettings.uniform.inactiveColor = "default";

            const own = neutral(cloneHistoryChips());
            own.enabled = true;
            own.activeColor = "red";
            const rules =
                historyChipsFeature.pages.history?.css?.(own, { page: "history", locale: "de", settings }) ?? [];

            const joined = rules.join("\n");
            expect(joined).toContain("background-color:#007700");
            expect(joined).not.toContain("#cc0000");
        });

        it("ignores the own enabled flag while uniform mode is active", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.enabled = false;

            const own = cloneHistoryChips();
            own.enabled = true;
            expect(historyChipsFeature.pages.history?.css?.(own, { page: "history", locale: "de", settings })).toEqual(
                [],
            );
        });

        it("validates the uniform slice with uniform error paths", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "custom";
            settings.chipSettings.uniform.activeColorHex = "nope";

            const errors = historyChipsFeature.validate!(cloneHistoryChips(), settings);
            expect(errors.map((e) => e.path)).toContain("chipSettings.uniform.activeColorHex");
        });
    });

    describe("page scope", () => {
        it("has no behavior on home, watch or channel", () => {
            expect(historyChipsFeature.pages.home).toBeUndefined();
            expect(historyChipsFeature.pages.watch).toBeUndefined();
            expect(historyChipsFeature.pages.channel).toBeUndefined();
            expect(historyChipsFeature.pages["*"]).toBeUndefined();
        });
    });

    describe("liveApplyKeys", () => {
        it("lists all history-chips settings paths", () => {
            expect(historyChipsFeature.liveApplyKeys).toEqual([
                "historyChips.enabled",
                "historyChips.activeColor",
                "historyChips.activeColorHex",
                "historyChips.inactiveColor",
                "historyChips.inactiveColorHex",
                "historyChips.layout",
                "historyChips.chipSize",
                "historyChips.chipSizeCustom",
                "historyChips.align",
                "chipSettings.mode",
                "chipSettings.uniform",
            ]);
        });
    });
});

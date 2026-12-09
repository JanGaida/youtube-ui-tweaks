import { describe, it, expect } from "vitest";
import { feedChipsFeature } from "../features/feed-chips";
import type { FeedChipsSettings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the feed-chips feature — color override + layout/size/alignment (home page).
 *
 * Mirrors watch-chips but for the home chip bar (no outer `yt-related-chip-cloud-renderer`
 * scope). Verifies color rules, the stack-layout rules use the home bar/row selectors, chip
 * size and alignment rules, and liveApplyKeys includes every setting.
 */
const dummyCtx: PageCtx = { page: "home", locale: "de", settings: DEFAULT_SETTINGS };

function cloneFeedChips(): FeedChipsSettings {
    return structuredClone(DEFAULT_SETTINGS.feedChips) as FeedChipsSettings;
}

function css(slice: FeedChipsSettings): string[] {
    const behavior = feedChipsFeature.pages.home;
    return behavior?.css ? behavior.css(slice, dummyCtx) : [];
}

/** Builds home CSS with the shared settings' home scroll behaviour overridden. */
function cssWith(slice: FeedChipsSettings, homeScroll: "sticky" | "scroll"): string[] {
    const behavior = feedChipsFeature.pages.home;
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.chipSettings.homeScroll = homeScroll;
    return behavior?.css ? behavior.css(slice, { page: "home", locale: "de", settings }) : [];
}

describe("feed-chips feature", () => {
    // * Curated defaults (ADR 0007) ship enabled + red presets — neutralize the slice so
    //   each test states exactly the fields it asserts.
    function neutral(s: FeedChipsSettings): FeedChipsSettings {
        s.activeColor = "default";
        s.inactiveColor = "default";
        return s;
    }

    describe("CSS: color", () => {
        it("emits no rules when disabled", () => {
            const s = cloneFeedChips();
            s.enabled = false;
            expect(css(s)).toEqual([]);
        });

        it("emits active color rule", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.activeColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("background-color:#cc0000 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits a dark-red background + white text for inactive red chips", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.inactiveColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("background-color:#7a1010 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits inactive color rule with a contrast text override", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.inactiveColor = "blue";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("background-color:#001f4e !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("uses dark text for the white inactive preset", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.inactiveColor = "white";
            const rules = css(s);
            expect(rules[0]).toContain("background-color:#e5e5e5 !important");
            expect(rules[0]).toContain("color:#0f0f0f !important");
        });
    });

    describe("CSS: layout hide", () => {
        it("emits no layout rules when layout is collapse", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.layout = "collapse";
            expect(css(s)).toEqual([]);
        });

        it("unfixes the native wrapper for collapse + scroll", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.layout = "collapse";
            const rules = cssWith(s, "scroll");
            expect(rules.length).toBe(2);
            expect(rules[0]).toContain("#chips-wrapper { position:static !important");
            expect(rules[0]).toContain("height:auto !important");
            expect(rules[1]).toContain("#frosted-glass");
            expect(rules[1]).toContain("var(--ytd-masthead-height, 56px)");
        });

        it("emits display:none for the home chip bar when layout is hide", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.layout = "hide";
            const rules = css(s);
            expect(rules.length).toBe(3);
            expect(rules[0]).toContain("ytd-feed-filter-chip-bar-renderer");
            expect(rules[0]).toContain("display:none !important");
            expect(rules[1]).toContain(":has(> ytd-feed-filter-chip-bar-renderer)");
            expect(rules[1]).toContain("height:auto !important");
            expect(rules[2]).toContain("ytd-masthead[frosted-glass-mode] #frosted-glass");
            expect(rules[2]).toContain("var(--ytd-masthead-height-accounting-for-hidden, 56px)");
        });

        it("emits color + hide rules together", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.activeColor = "green";
            s.layout = "hide";
            const rules = css(s);
            expect(rules.length).toBe(4);
            expect(rules[0]).toContain("#007700");
            expect(rules[1]).toContain("display:none");
            expect(rules[2]).toContain(":has(> ytd-feed-filter-chip-bar-renderer)");
            expect(rules[3]).toContain("#frosted-glass");
        });
    });

    describe("CSS: chip size", () => {
        it("emits no size rule for standard", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.chipSize = "standard";
            expect(css(s)).toEqual([]);
        });

        it("emits the explicit chip size override", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.chipSize = "large";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("yt-chip-cloud-chip-renderer .ytChipShapeChip");
            expect(rules[0]).toContain("height:40px !important");
            expect(rules[0]).toContain("font-size:16px !important");
        });

        it("emits the custom chip height without touching the font size", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.chipSize = "custom";
            s.chipSizeCustom = 38;
            const rules = css(s);
            expect(rules[0]).toContain("height:38px !important");
            expect(rules[0]).toContain("min-height:38px !important");
            expect(rules[0]).not.toContain("font-size");
        });
    });

    describe("CSS: layout stack", () => {
        function stackCss(align: FeedChipsSettings["align"]): string[] {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = align;
            return css(s);
        }

        it("emits the shared stack rules with the home bar/row selectors", () => {
            const rules = stackCss("left");
            expect(rules.length).toBe(8);
            const joined = rules.join("\n");
            expect(joined).toContain("ytd-feed-filter-chip-bar-renderer");
            expect(joined).toContain("#chips-content");
            expect(joined).toContain("var(--yt-tweaks-chip-bar-h, 56px)");
            expect(joined).toContain("#chips-wrapper");
            expect(joined).toContain("width:100% !important");
            expect(joined).toContain("flex-wrap:wrap");
            expect(rules[0]).not.toContain("height:auto");
        });

        it("extends the backdrop to every wrapped row for stack + sticky", () => {
            const rules = stackCss("left");
            const glassRule = rules[rules.length - 1];
            expect(glassRule).toContain("ytd-masthead[frosted-glass-mode] #frosted-glass");
            expect(glassRule).toContain("var(--yt-tweaks-glass-h");
            expect(glassRule).toContain("calc(var(--ytd-masthead-height, 56px) + 56px)");
        });

        it("unfixes the wrapper and shrinks the backdrop for stack + scroll", () => {
            const s = neutral(cloneFeedChips());
            s.enabled = true;
            s.layout = "stack";
            const rules = cssWith(s, "scroll");
            const joined = rules.join("\n");
            expect(rules.length).toBe(8);
            expect(joined).toContain("#chips-wrapper { position:static !important");
            expect(joined).toContain("ytd-feed-filter-chip-bar-renderer { height:auto !important; }");
            expect(joined).not.toContain("var(--yt-tweaks-chip-bar-h");
            expect(rules[rules.length - 1]).toContain("var(--ytd-masthead-height, 56px)");
        });

        it("keeps the flex default (no justify rule) for left", () => {
            expect(stackCss("left").join("\n")).not.toContain("justify-content");
        });

        it("centers wrapped chips", () => {
            expect(stackCss("center").join("\n")).toContain("justify-content:center !important");
        });

        it("right-aligns wrapped chips", () => {
            expect(stackCss("right").join("\n")).toContain("justify-content:flex-end !important");
        });
    });

    describe("uniform scope", () => {
        it("uses the shared uniform slice while chipSettings.mode is uniform", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "green";
            settings.chipSettings.uniform.inactiveColor = "default";

            const own = neutral(cloneFeedChips());
            own.enabled = true;
            own.activeColor = "red";
            const rules = feedChipsFeature.pages.home?.css?.(own, { page: "home", locale: "de", settings }) ?? [];

            const joined = rules.join("\n");
            expect(joined).toContain("background-color:#007700");
            expect(joined).not.toContain("#cc0000");
        });

        it("validates the uniform slice with uniform error paths", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "custom";
            settings.chipSettings.uniform.activeColorHex = "nope";

            const errors = feedChipsFeature.validate!(cloneFeedChips(), settings);
            expect(errors.map((e) => e.path)).toContain("chipSettings.uniform.activeColorHex");
        });
    });

    describe("validation", () => {
        it("accepts default settings", () => {
            expect(feedChipsFeature.validate!(cloneFeedChips())).toEqual([]);
        });

        it("rejects invalid custom hex", () => {
            const s = cloneFeedChips();
            s.activeColor = "custom";
            s.activeColorHex = "nope";
            const errors = feedChipsFeature.validate!(s);
            expect(errors.map((e) => e.path)).toContain("feedChips.activeColorHex");
        });
    });

    describe("liveApplyKeys", () => {
        it("lists all feed-chips settings paths", () => {
            expect(feedChipsFeature.liveApplyKeys).toEqual([
                "feedChips.enabled",
                "feedChips.activeColor",
                "feedChips.activeColorHex",
                "feedChips.inactiveColor",
                "feedChips.inactiveColorHex",
                "feedChips.layout",
                "feedChips.chipSize",
                "feedChips.chipSizeCustom",
                "feedChips.align",
                "chipSettings.mode",
                "chipSettings.uniform",
                "chipSettings.homeScroll",
            ]);
        });
    });
});

// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { channelChipsFeature } from "../features/channel-chips";
import type { ChannelChipsSettings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the channel-chips feature — CSS rule generation + hex validation.
 *
 * Mirrors watch-chips (pure-CSS color override) but scoped to the channel page's chip-cloud
 * renderer (`yt-chip-cloud-renderer`). Verifies the CSS is emitted only when enabled, scoped
 * to that renderer, and applies the preset/custom colors to active + inactive chips.
 * Validator mirrors feed-chips/watch-chips (custom-hex regex when mode === "custom").
 */
const dummyCtx: PageCtx = { page: "channel", locale: "de", settings: DEFAULT_SETTINGS };

function cloneChannelChips(): ChannelChipsSettings {
    return structuredClone(DEFAULT_SETTINGS.channelChips) as ChannelChipsSettings;
}

/** Extracts the CSS behavior (channel page). */
function css(slice: ChannelChipsSettings): string[] {
    const behavior = channelChipsFeature.pages.channel;
    return behavior?.css ? behavior.css(slice, dummyCtx) : [];
}

describe("channel-chips feature", () => {
    // * Curated defaults (ADR 0007) ship enabled + red presets — neutralize the slice so each
    //   test states exactly the fields it asserts.
    function neutral(s: ChannelChipsSettings): ChannelChipsSettings {
        s.activeColor = "default";
        s.inactiveColor = "default";
        s.layout = "collapse";
        return s;
    }

    describe("CSS generation", () => {
        it("emits no rules when disabled", () => {
            const s = cloneChannelChips();
            s.enabled = false;
            expect(css(s)).toEqual([]);
        });

        it("emits no rules when enabled but both colors are default", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            expect(css(s)).toEqual([]);
        });

        it("emits active rule page-wide (channel-scoped feature, no outer renderer prefix)", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.activeColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("yt-chip-cloud-chip-renderer[selected] .ytChipShapeChip");
            expect(rules[0]).toContain("yt-chip-cloud-chip-renderer .ytChipShapeChip.ytChipShapeActive");
            expect(rules[0]).not.toContain("yt-chip-cloud-renderer ");
            expect(rules[0]).toContain("background-color:#cc0000 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits a dark-red background + white text for inactive red chips", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.inactiveColor = "red";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain("yt-chip-cloud-chip-renderer");
            expect(rules[0]).toContain("background-color:#7a1010 !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("emits inactive rule page-wide (channel-scoped feature, no outer renderer prefix)", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.inactiveColor = "blue";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toContain(".ytChipShapeInactive");
            expect(rules[0]).toContain(".ytChipShapeChip:not(.ytChipShapeActive)");
            expect(rules[0]).not.toContain("yt-chip-cloud-renderer ");
            expect(rules[0]).toContain("background-color:#001f4e !important");
            expect(rules[0]).toContain("color:#fff !important");
        });

        it("uses dark text for the white inactive preset", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.inactiveColor = "white";
            const rules = css(s);
            expect(rules[0]).toContain("background-color:#e5e5e5 !important");
            expect(rules[0]).toContain("color:#0f0f0f !important");
        });

        it("emits the explicit chip size override", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.chipSize = "large";
            const rules = css(s);
            expect(rules[0]).toContain("height:40px !important");
            expect(rules[0]).toContain("font-size:16px !important");
        });

        it("emits the custom chip height without touching the font size", () => {
            const s = neutral(cloneChannelChips());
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
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.chipSize = "custom";
            s.chipSizeCustom = 999;
            expect(css(s)[0]).toContain("height:56px !important");
            s.chipSizeCustom = 3;
            expect(css(s)[0]).toContain("height:20px !important");
        });

        it("uses custom hex when mode is custom", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.activeColor = "custom";
            s.activeColorHex = "#abcdef";
            const rules = css(s);
            expect(rules[0]).toContain("background-color:#abcdef !important");
        });

        it("emits both active + inactive rules when both set", () => {
            const s = neutral(cloneChannelChips());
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
        it("emits stack layout rules for both documented bar structures", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.layout = "stack";
            const rules = css(s);
            // * 2 x 6 stack rules: home-like bar and chip-cloud structure.
            expect(rules.length).toBe(12);
            const joined = rules.join("\n");
            expect(joined).toContain("ytd-feed-filter-chip-bar-renderer");
            expect(joined).toContain("#chips-content");
            expect(joined).toContain("yt-chip-cloud-renderer");
            expect(joined).toContain("#container");
            expect(joined).toContain("height:auto");
            expect(joined).toContain("flex-direction:column");
            expect(joined).toContain("overflow:visible");
            expect(joined).toContain("transform:none");
            expect(joined).toContain("white-space:normal");
            expect(joined).toContain("flex-wrap:wrap");
            expect(joined).toContain("display:none");
            expect(joined).toContain("margin: 0 4px 4px 0");
        });

        it("keeps the flex default (no justify rule) for left", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "left";
            expect(css(s).join("\n")).not.toContain("justify-content");
        });

        it("centers wrapped chips", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "center";
            expect(css(s).join("\n")).toContain("justify-content:center !important");
        });

        it("right-aligns wrapped chips", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.layout = "stack";
            s.align = "right";
            expect(css(s).join("\n")).toContain("justify-content:flex-end !important");
        });

        it("emits color + stack rules together", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.activeColor = "red";
            s.layout = "stack";
            const rules = css(s);
            // * 1 color rule + 2 x 6 stack rules.
            expect(rules.length).toBe(13);
            expect(rules[0]).toContain("background-color:#cc0000");
            expect(rules[1]).toContain("height:auto");
        });
    });

    describe("layout: hide", () => {
        it("hides only the channel filter-chip bar", () => {
            const s = neutral(cloneChannelChips());
            s.enabled = true;
            s.layout = "hide";
            const rules = css(s);
            expect(rules.length).toBe(1);
            expect(rules[0]).toBe(
                "ytd-feed-filter-chip-bar-renderer, yt-chip-cloud-renderer { display:none !important; }",
            );
        });

        it("emits color + hide rules together", () => {
            const s = neutral(cloneChannelChips());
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
            expect(channelChipsFeature.validate!(cloneChannelChips())).toEqual([]);
        });

        it("accepts valid custom hex when mode is custom", () => {
            const s = cloneChannelChips();
            s.activeColor = "custom";
            s.activeColorHex = "#ff0033";
            expect(channelChipsFeature.validate!(s)).toEqual([]);
        });

        it("rejects invalid active hex when mode is custom", () => {
            const s = cloneChannelChips();
            s.activeColor = "custom";
            s.activeColorHex = "not-a-hex";
            const errors = channelChipsFeature.validate!(s);
            expect(errors.map((e) => e.path)).toContain("channelChips.activeColorHex");
        });

        it("rejects invalid inactive hex when mode is custom", () => {
            const s = cloneChannelChips();
            s.inactiveColor = "custom";
            s.inactiveColorHex = "#xyz";
            const errors = channelChipsFeature.validate!(s);
            expect(errors.map((e) => e.path)).toContain("channelChips.inactiveColorHex");
        });

        it("accepts #rrggbbaa 8-digit hex", () => {
            const s = cloneChannelChips();
            s.activeColor = "custom";
            s.activeColorHex = "#ff003380";
            expect(channelChipsFeature.validate!(s)).toEqual([]);
        });
    });

    describe("uniform scope", () => {
        it("uses the shared uniform slice while chipSettings.mode is uniform", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "green";
            settings.chipSettings.uniform.inactiveColor = "default";

            const own = neutral(cloneChannelChips());
            own.enabled = true;
            own.activeColor = "red";
            const rules =
                channelChipsFeature.pages.channel?.css?.(own, { page: "channel", locale: "de", settings }) ?? [];

            const joined = rules.join("\n");
            expect(joined).toContain("background-color:#007700");
            expect(joined).not.toContain("#cc0000");
        });

        it("ignores the own enabled flag while uniform mode is active", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.enabled = false;

            const own = cloneChannelChips();
            own.enabled = true;
            expect(channelChipsFeature.pages.channel?.css?.(own, { page: "channel", locale: "de", settings })).toEqual(
                [],
            );
        });

        it("validates the uniform slice with uniform error paths", () => {
            const settings = structuredClone(DEFAULT_SETTINGS);
            settings.chipSettings.mode = "uniform";
            settings.chipSettings.uniform.activeColor = "custom";
            settings.chipSettings.uniform.activeColorHex = "nope";

            const errors = channelChipsFeature.validate!(cloneChannelChips(), settings);
            expect(errors.map((e) => e.path)).toContain("chipSettings.uniform.activeColorHex");
        });
    });

    describe("page scope", () => {
        it("has no behavior on home or watch", () => {
            expect(channelChipsFeature.pages.home).toBeUndefined();
            expect(channelChipsFeature.pages.watch).toBeUndefined();
            expect(channelChipsFeature.pages["*"]).toBeUndefined();
        });
    });

    describe("liveApplyKeys", () => {
        it("lists all channel-chips settings paths", () => {
            expect(channelChipsFeature.liveApplyKeys).toEqual([
                "channelChips.enabled",
                "channelChips.activeColor",
                "channelChips.activeColorHex",
                "channelChips.inactiveColor",
                "channelChips.inactiveColorHex",
                "channelChips.layout",
                "channelChips.chipSize",
                "channelChips.chipSizeCustom",
                "channelChips.align",
                "chipSettings.mode",
                "chipSettings.uniform",
            ]);
        });
    });
});

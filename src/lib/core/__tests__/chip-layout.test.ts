import { describe, it, expect } from "vitest";
import { chipColorCss, chipSizeCss, stackLayoutCss, CHIP_SEL } from "../features/chip-layout";

/**
 * Tests for the shared chip-layout helpers.
 *
 * Verifies the stack rule set threads the bar + row selectors correctly for both the home chip
 * bar (`ytd-feed-filter-chip-bar-renderer` + `#chips-content`) and the watch-page related chip
 * bar (`yt-related-chip-cloud-renderer yt-chip-cloud-renderer` + `#container`). The inner IDs
 * (`#scroll-container`, `#chips`, `#left-arrow`, `#right-arrow`) are identical on both.
 * Also covers per-line alignment and the explicit chip-size overrides.
 */
describe("chip-layout stackLayoutCss", () => {
    it("emits 6 rules for the flow variant", () => {
        expect(stackLayoutCss({ bar: "x", row: "#y" }).length).toBe(6);
    });

    it("threads the bar selector into every rule", () => {
        const rules = stackLayoutCss({ bar: "ytd-feed-filter-chip-bar-renderer", row: "#chips-content" });
        for (const r of rules) {
            expect(r).toContain("ytd-feed-filter-chip-bar-renderer");
        }
    });

    it("sets the bar height to auto (overlap fix)", () => {
        const rules = stackLayoutCss({ bar: "ytd-feed-filter-chip-bar-renderer", row: "#chips-content" });
        expect(rules[0]).toContain("ytd-feed-filter-chip-bar-renderer { height:auto");
    });

    it("uses the row selector in the flex-direction rule", () => {
        const rules = stackLayoutCss({ bar: "ytd-feed-filter-chip-bar-renderer", row: "#chips-content" });
        expect(rules[1]).toContain("#chips-content");
        expect(rules[1]).toContain("flex-direction:column");
    });

    it("includes the core stack declarations", () => {
        const joined = stackLayoutCss({ bar: "x", row: "#y" }).join("\n");
        expect(joined).toContain("height:auto");
        expect(joined).toContain("flex-direction:column");
        expect(joined).toContain("overflow:visible");
        expect(joined).toContain("transform:none");
        expect(joined).toContain("white-space:normal");
        expect(joined).toContain("display:flex");
        expect(joined).toContain("flex-wrap:wrap");
        expect(joined).toContain("display:none");
    });

    it("tightens chip margins for dense spacing", () => {
        const joined = stackLayoutCss({ bar: "x", row: "#y" }).join("\n");
        expect(joined).toContain("margin: 0 4px 4px 0");
    });

    it("hides both arrows scoped to the bar", () => {
        const rules = stackLayoutCss({ bar: "yt-related-chip-cloud-renderer", row: "#container" });
        const joined = rules.join("\n");
        expect(joined).toContain("yt-related-chip-cloud-renderer #left-arrow");
        expect(joined).toContain("yt-related-chip-cloud-renderer #right-arrow");
    });

    it("exports the chip selector", () => {
        expect(CHIP_SEL).toBe("yt-chip-cloud-chip-renderer");
    });

    it("emits no justify rule for left (flex default)", () => {
        const joined = stackLayoutCss({ bar: "x", row: "#y", align: "left" }).join("\n");
        expect(joined).not.toContain("justify-content");
    });

    it("centers wrapped chips", () => {
        const joined = stackLayoutCss({ bar: "x", row: "#y", align: "center" }).join("\n");
        expect(joined).toContain("justify-content:center !important");
    });

    it("right-aligns wrapped chips", () => {
        const joined = stackLayoutCss({ bar: "x", row: "#y", align: "right" }).join("\n");
        expect(joined).toContain("justify-content:flex-end !important");
    });
});

describe("chip-layout stackLayoutCss fixed-overlay (home)", () => {
    const opts = {
        bar: "ytd-feed-filter-chip-bar-renderer",
        row: "#chips-content",
        variant: "fixed-overlay" as const,
    };

    it("emits 7 rules (adds the wrapper rule, keeps the row)", () => {
        expect(stackLayoutCss(opts).length).toBe(7);
    });

    it("supplies the bar height from the measured custom property, never height:auto", () => {
        const rules = stackLayoutCss(opts);
        expect(rules[0]).toBe(
            "ytd-feed-filter-chip-bar-renderer { height:var(--yt-tweaks-chip-bar-h, 56px) !important; }",
        );
        expect(rules.join("\n")).not.toContain("ytd-feed-filter-chip-bar-renderer { height:auto");
    });

    it("lets the fixed wrapper grow with the wrapped rows", () => {
        expect(stackLayoutCss(opts)[1]).toContain(
            "#chips-wrapper { height:auto !important; min-height:0 !important; }",
        );
    });

    it("constrains the carousel chips row so flex-wrap can wrap", () => {
        const chipsRule = stackLayoutCss(opts).find((r) => r.includes("#chips {")) ?? "";
        expect(chipsRule).toContain("width:100% !important");
        expect(chipsRule).toContain("min-width:0 !important");
        expect(chipsRule).toContain("max-width:100% !important");
        expect(chipsRule).toContain("transform:none !important");
    });

    it("keeps chips from shrinking and keeps the dense margin", () => {
        const chipRule = stackLayoutCss(opts).find((r) => r.includes(CHIP_SEL)) ?? "";
        expect(chipRule).toContain("flex:0 0 auto !important");
        expect(chipRule).toContain("margin: 0 4px 4px 0 !important");
    });

    it("still supports per-line alignment", () => {
        const joined = stackLayoutCss({ ...opts, align: "center" }).join("\n");
        expect(joined).toContain("justify-content:center !important");
    });
});

describe("chip-layout stackLayoutCss flow-unfixed (home scroll)", () => {
    const opts = {
        bar: "ytd-feed-filter-chip-bar-renderer",
        row: "#chips-content",
        variant: "flow-unfixed" as const,
    };

    it("emits 7 rules and grows the bar with height:auto", () => {
        const rules = stackLayoutCss(opts);
        expect(rules.length).toBe(7);
        expect(rules[0]).toBe("ytd-feed-filter-chip-bar-renderer { height:auto !important; }");
        expect(rules.join("\n")).not.toContain("var(--yt-tweaks-chip-bar-h");
    });

    it("puts the fixed wrapper back into flow", () => {
        expect(stackLayoutCss(opts)[1]).toContain(
            "#chips-wrapper { position:static !important; height:auto !important; min-height:0 !important; }",
        );
    });

    it("keeps the home width fixes and chip shrink", () => {
        const joined = stackLayoutCss(opts).join("\n");
        expect(joined).toContain("width:100% !important");
        expect(joined).toContain("min-width:0 !important");
        expect(joined).toContain("max-width:100% !important");
        expect(joined).toContain("flex:0 0 auto !important");
    });

    it("still supports per-line alignment", () => {
        expect(stackLayoutCss({ ...opts, align: "center" }).join("\n")).toContain("justify-content:center !important");
    });
});

describe("chip-layout chipSizeCss", () => {
    it("emits no rule for standard", () => {
        expect(chipSizeCss("yt-chip-cloud-chip-renderer .ytChipShapeChip", "standard")).toBeNull();
    });

    it("emits the small/large declarations", () => {
        expect(chipSizeCss("x", "small")).toBe(
            "x { height:24px !important; min-height:24px !important; font-size:12px !important; }",
        );
        expect(chipSizeCss("x", "large")).toBe(
            "x { height:40px !important; min-height:40px !important; font-size:16px !important; }",
        );
    });

    it("emits only the height for a custom size (font stays native)", () => {
        expect(chipSizeCss("x", "custom", 44)).toBe("x { height:44px !important; min-height:44px !important; }");
    });

    it("clamps an out-of-range custom size and falls back to the default", () => {
        expect(chipSizeCss("x", "custom", 999)).toContain("height:56px");
        expect(chipSizeCss("x", "custom", 3)).toContain("height:20px");
        expect(chipSizeCss("x", "custom")).toContain("height:32px");
        expect(chipSizeCss("x", "custom", Number.NaN)).toContain("height:32px");
    });
});

describe("chip-layout chipColorCss", () => {
    const base = {
        active: "#cc0000" as string | null,
        activeText: "#fff",
        inactive: null as string | null,
        inactiveText: "",
        size: "standard" as const,
    };

    it("marks the active chip by host attributes and the surface state class", () => {
        const [rule] = chipColorCss(base);
        expect(rule).toContain("yt-chip-cloud-chip-renderer[selected] .ytChipShapeChip");
        expect(rule).toContain("yt-chip-cloud-chip-renderer.iron-selected .ytChipShapeChip");
        expect(rule).toContain('yt-chip-cloud-chip-renderer[aria-selected="true"] .ytChipShapeChip');
        expect(rule).toContain("yt-chip-cloud-chip-renderer .ytChipShapeChip.ytChipShapeActive");
    });

    it("never lets the inactive rule recolor an active surface", () => {
        const [rule] = chipColorCss({ ...base, active: null, inactive: "#7a1010", inactiveText: "#fff" });
        expect(rule).toContain(".ytChipShapeChip.ytChipShapeInactive");
        expect(rule).toContain(".ytChipShapeChip:not(.ytChipShapeActive)");
    });

    it("prefixes every state selector with the scope", () => {
        const [rule] = chipColorCss({ ...base, scope: "yt-related-chip-cloud-renderer" });
        const selectorPart = rule.slice(0, rule.indexOf(" {"));
        for (const selector of selectorPart.split(", ")) {
            expect(selector.startsWith("yt-related-chip-cloud-renderer ")).toBe(true);
        }
    });

    it("keeps the rule order active → inactive → size", () => {
        const rules = chipColorCss({
            ...base,
            inactive: "#7a1010",
            inactiveText: "#fff",
            size: "large",
        });
        expect(rules.length).toBe(3);
        expect(rules[0]).toContain("#cc0000");
        expect(rules[1]).toContain("#7a1010");
        expect(rules[2]).toContain("height:40px");
    });

    it("passes the custom height into the size rule", () => {
        const rules = chipColorCss({ ...base, size: "custom", sizePx: 42 });
        expect(rules[1]).toContain("height:42px !important");
    });
});

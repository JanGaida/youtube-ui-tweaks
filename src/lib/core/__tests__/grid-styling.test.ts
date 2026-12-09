import { describe, it, expect } from "vitest";
import { formatRem, gridStylingFeature, metaLineHeightRem, titleLineHeightRem } from "../features/grid-styling";
import { DEFAULT_SETTINGS, type StylingSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Pure-logic tests for the grid-styling feature validator + numeric typography (design-contracts.md).
 *
 * The font size is a numeric rem stepper value; the line height stays coupled and is derived
 * (title × 1.37 rounded to 0.05rem, meta × 1.0), so the clamp/min-height invariants hold.
 */
describe("grid-styling validate", () => {
    const valid = structuredClone(DEFAULT_SETTINGS.styling);

    it("accepts valid numeric values", () => {
        const errors = gridStylingFeature.validate!(valid);
        expect(errors).toEqual([]);
    });

    it("rejects a non-numeric titleSize", () => {
        const s = structuredClone(valid) as StylingSettings;
        (s as unknown as Record<string, unknown>).titleSize = "huge";
        const errors = gridStylingFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("styling.titleSize");
        expect(errors.find((e) => e.path === "styling.titleSize")?.message).toContain("Number");
    });

    it("rejects an out-of-range metaSize", () => {
        const s = structuredClone(valid) as StylingSettings;
        s.metaSize = 5;
        const errors = gridStylingFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("styling.metaSize");
        expect(errors.find((e) => e.path === "styling.metaSize")?.message).toContain("greater than");
    });

    it("rejects a negative metaSpacing", () => {
        const s = structuredClone(valid) as StylingSettings;
        s.metaSpacing = -1;
        const errors = gridStylingFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("styling.metaSpacing");
        expect(errors.find((e) => e.path === "styling.metaSpacing")?.message).toContain("less than");
    });

    it("rejects an unknown metaLayout", () => {
        const s = structuredClone(valid) as StylingSettings;
        (s as unknown as Record<string, unknown>).metaLayout = "two-rows";
        const errors = gridStylingFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("styling.metaLayout");
    });

    it("rejects an unknown metaStatsGap", () => {
        const s = structuredClone(valid) as StylingSettings;
        (s as unknown as Record<string, unknown>).metaStatsGap = "16px";
        const errors = gridStylingFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("styling.metaStatsGap");
    });

    it("reports multiple errors at once", () => {
        const s = structuredClone(valid) as StylingSettings;
        (s as unknown as Record<string, unknown>).titleSize = "a";
        (s as unknown as Record<string, unknown>).metaSize = "b";
        (s as unknown as Record<string, unknown>).metaSpacing = "c";
        const errors = gridStylingFeature.validate!(s);
        expect(errors.length).toBe(3);
    });
});

/**
 * Tests for the derived typography pairs — font-size is numeric, line-height stays coupled
 * (line-clamp / min-height-calc invariants can never break via mismatched pairs).
 */
describe("grid-styling typography", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };

    it("reproduces every legacy title preset exactly", () => {
        const legacy: [number, number][] = [
            [1.1, 1.5],
            [1.2, 1.65],
            [1.35, 1.85],
            [1.5, 2.05],
            [1.65, 2.25],
        ];
        for (const [fontSize, expectedLineHeight] of legacy) {
            expect(titleLineHeightRem(fontSize)).toBe(expectedLineHeight);
            // * line-height ≥ font-size at every size — text never clips vertically.
            expect(titleLineHeightRem(fontSize)).toBeGreaterThanOrEqual(fontSize);
        }
    });

    it("derives the meta line-height 1:1 and formats rem without trailing zeros", () => {
        expect(metaLineHeightRem(1.15)).toBe(1.15);
        expect(formatRem(1.35)).toBe("1.35rem");
        expect(formatRem(1.3)).toBe("1.3rem");
        expect(formatRem(2)).toBe("2rem");
    });

    it("default settings (medium) emit the exact default pair values", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const titleRule = css.find((r) => r.includes(".ytLockupMetadataViewModelTitle {"));
        expect(titleRule).toContain("font-size: 1.35rem");
        expect(titleRule).toContain("line-height: 1.85rem");
        const metaRule = css.find((r) => r.includes(".ytContentMetadataViewModelMetadataText {"));
        expect(metaRule).toContain("font-size: 1.15rem");
        expect(metaRule).toContain("line-height: 1.15rem");
        const padRule = css.find((r) => r.includes("padding-top"));
        expect(padRule).toContain("padding-top: 0.65rem");
    });

    it("emits numeric values and the derived line-height (1.1 title, 0.95 spacing)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.titleSize = 1.1;
        s.metaSize = 1.0;
        s.metaSpacing = 0.95;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const titleRule = css.find((r) => r.includes(".ytLockupMetadataViewModelTitle {"));
        expect(titleRule).toContain("font-size: 1.1rem");
        expect(titleRule).toContain("line-height: 1.5rem");
        const metaRule = css.find((r) => r.includes(".ytContentMetadataViewModelMetadataText {"));
        expect(metaRule).toContain("font-size: 1rem");
        expect(metaRule).toContain("line-height: 1rem");
        const padRule = css.find((r) => r.includes("padding-top"));
        expect(padRule).toContain("padding-top: 0.95rem");
    });

    it("title rule emits no margins (margins are removed — ADR 0006; avatar margin stays)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        // * No TITLE rule may carry margins — the avatar margin-right (channel icon) is untouched.
        const titleRules = css.filter((r) => r.includes("MetadataViewModelTitle"));
        expect(titleRules.length).toBeGreaterThan(0);
        expect(titleRules.every((r) => !r.includes("margin-left") && !r.includes("margin-right"))).toBe(true);
    });

    it("renders the avatar margin as a numeric rem value", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        expect(css).toContain(`.ytLockupMetadataViewModelAvatar { margin-right: 1.2rem !important; }`);

        s.avatar.margin = 2;
        const custom = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        expect(custom).toContain(`.ytLockupMetadataViewModelAvatar { margin-right: 2rem !important; }`);
    });

    it("junk numeric values fall back to the defaults (no NaN in CSS)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        (s as unknown as Record<string, unknown>).titleSize = "garbage";
        (s as unknown as Record<string, unknown>).metaSpacing = "garbage";
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const titleRule = css.find((r) => r.includes(".ytLockupMetadataViewModelTitle {"));
        expect(titleRule).toContain("font-size: 1.35rem");
        expect(titleRule).not.toContain("NaN");
        const padRule = css.find((r) => r.includes("padding-top"));
        expect(padRule).toContain("padding-top: 0.65rem");
    });
});

/**
 * Tests for the forceEqualHeight CSS rule — uses title min-height (reserves max-lines worth of
 * space). The menu button's vertical placement is owned by styling.menuButton.position, not this
 * block. Skipped for "99".
 */
describe("grid-styling forceEqualHeight CSS", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };
    // * The equal-height chain must use DESCENDANT selectors: YT has #contents/row wrappers
    //   between the renderer and the items, so `renderer > item` never matched (live 2026-11-23).
    const findChainRule = (css: string[], needle: string): string | undefined =>
        css.find((r) => r.includes(needle) && r.startsWith("ytd-rich-grid-renderer ytd-rich-item-renderer"));
    /** Any rule that targets the renderer element itself (must not exist for align-items). */
    const findRendererAlignRule = (css: string[]): string | undefined =>
        css.find((r) => /^ytd-rich-grid-renderer\s*\{/.test(r));
    const findMinHeightRule = (css: string[]): string | undefined => css.find((r) => r.includes("min-height: calc"));
    const findMenuMarginRule = (css: string[]): string | undefined =>
        css.find((r) => r.includes("margin") && r.includes("MenuButton"));

    it("emits the descendant equal-height chain and leaves the renderer align-items alone", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.forceEqualHeight = true;
        s.titleMaxLines = "2";
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        expect(findChainRule(css, "> #content")).toContain("height: 100%");
        expect(findChainRule(css, ".ytLockupViewModelWrapper")).toContain("height: 100%");
        expect(findChainRule(css, ".ytLockupViewModelHost")).toContain("flex-direction: column");
        expect(findMinHeightRule(css)).toBeDefined();
        // * Vertical menu placement belongs to styling.menuButton.position (absolute offsets),
        //   not to the equal-height block.
        expect(findMenuMarginRule(css)).toBeUndefined();
        // * Native `align-items: center` on the flex-column renderer provides the side gutters.
        expect(findRendererAlignRule(css)).toBeUndefined();
        // * No stale child-combinator rule may survive.
        expect(css.some((r) => r.includes("ytd-rich-grid-renderer > ytd-rich-item-renderer"))).toBe(false);
    });

    it("min-height rule uses the derived lineHeight * titleMaxLines", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.forceEqualHeight = true;
        s.titleMaxLines = "3";
        s.titleSize = 1.35;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const rule = findMinHeightRule(css);
        expect(rule).toContain("calc(1.85rem * 3)");
    });

    it("title rule owns the clamp chain and its height (bug #2: clamp count is the only height authority)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.titleMaxLines = "3";
        s.titleSize = 1.35;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const titleRule = css.find((r) => r.includes(".ytLockupMetadataViewModelTitle {"));
        expect(titleRule).toContain("-webkit-line-clamp: 3");
        // * ! max-height must be overridden explicitly — otherwise YouTube's native anchor
        //   max-height returns and clips one line early. A calc(LH × N) would be a SECOND height
        //   authority and is exactly what placed the ellipsis mid-title.
        expect(titleRule).toContain("max-height: none");
        expect(titleRule).not.toContain("max-height: calc");
        expect(titleRule).toContain("height: auto");
        expect(titleRule).toContain("overflow: hidden");
        expect(titleRule).toContain("display: -webkit-box");
        expect(titleRule).toContain("-webkit-box-orient: vertical");
        // * Standard clamp trio on the anchor (2026-11-18): in engines where `line-clamp` /
        //   `continue` are NOT aliases of the -webkit-* pair, a native `continue: auto` keeps
        //   flowing the rest after the ellipsis (mid-word truncation + continuation).
        expect(titleRule).toContain("line-clamp: 3");
        expect(titleRule).toContain("block-ellipsis: auto");
        expect(titleRule).toContain("continue: discard");
        expect(titleRule).toContain("text-overflow: clip");
    });

    it('"99" (all lines) releases the clamp entirely (no max-height, clamp unset)', () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.titleMaxLines = "99";
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        const titleRule = css.find((r) => r.includes(".ytLockupMetadataViewModelTitle {"));
        expect(titleRule).toContain("-webkit-line-clamp: unset");
        expect(titleRule).toContain("line-clamp: unset");
        expect(titleRule).toContain("continue: discard");
        expect(titleRule).toContain("max-height: none");
        expect(titleRule).toContain("overflow: visible");
        expect(titleRule).toContain("display: block");
        expect(titleRule).not.toContain("calc(1.85rem * 99)");
    });

    it("does not emit stretch rule when forceEqualHeight is false", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.forceEqualHeight = false;
        s.titleMaxLines = "2";
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        expect(findChainRule(css, ".ytLockupViewModelHost")).toBeUndefined();
        expect(findMinHeightRule(css)).toBeUndefined();
        expect(findMenuMarginRule(css)).toBeUndefined();
    });

    it("does not emit stretch rule when titleMaxLines is '99' (all lines)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.forceEqualHeight = true;
        s.titleMaxLines = "99";
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        expect(findChainRule(css, ".ytLockupViewModelHost")).toBeUndefined();
        expect(findMinHeightRule(css)).toBeUndefined();
        expect(findMenuMarginRule(css)).toBeUndefined();
    });

    it("does not emit title/meta CSS when styling is disabled (avatar/menu still emit)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = false;
        s.forceEqualHeight = true;
        const css = gridStylingFeature.pages.home!.css!(s, dummyCtx);
        // * titleMetaCss returns [] when disabled — no title/meta rules, no forceEqualHeight.
        expect(css.find((r) => r.includes(".ytLockupMetadataViewModelTitle"))).toBeUndefined();
        expect(findChainRule(css, ".ytLockupViewModelHost")).toBeUndefined();
        expect(findMinHeightRule(css)).toBeUndefined();
    });
});

/**
 * Tests for the single-clamp-owner chain (bug #1): YouTube clamps ABOVE the title anchor
 * (h3.ytLockupMetadataViewModelHeadingReset) and may clamp the inner attributed-string span.
 * The anchor must be the ONLY clamp owner — every other level is released, otherwise long
 * titles get an ellipsis one line too early (content-dependent, hence "can happen").
 */
describe("grid-styling title clamp ownership", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };

    const titleCss = (overrides?: (s: StylingSettings) => void): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        overrides?.(s);
        return gridStylingFeature.pages.home!.css!(s, dummyCtx);
    };

    const headingRelease = (css: string[]): string | undefined =>
        css.find((r) => r.includes(".ytLockupMetadataViewModelHeadingReset {"));
    const spanRelease = (css: string[]): string | undefined =>
        css.find(
            (r) =>
                r.includes(".ytLockupMetadataViewModelTitle .ytAttributedStringHost {") &&
                r.includes("-webkit-line-clamp: unset"),
        );

    it("releases the native clamp on the h3 heading wrapper (both line branches)", () => {
        for (const lines of ["3", "99"]) {
            const rule = headingRelease(titleCss((s) => (s.titleMaxLines = lines)));
            expect(rule).toBeDefined();
            expect(rule).toContain("-webkit-line-clamp: unset");
            expect(rule).toContain("max-height: none");
            expect(rule).toContain("overflow: visible");
            expect(rule).toContain("display: block");
            expect(rule).toContain("height: auto");
        }
    });

    it("releases the native clamp on the inner attributed-string span (both line branches)", () => {
        for (const lines of ["3", "99"]) {
            const rule = spanRelease(titleCss((s) => (s.titleMaxLines = lines)));
            expect(rule).toBeDefined();
            expect(rule).toContain("-webkit-line-clamp: unset");
            expect(rule).toContain("max-height: none");
            expect(rule).toContain("overflow: visible");
        }
    });

    it("releases the native clamp on EVERY level inside the heading except the anchor", () => {
        const rule = titleCss((s) => (s.titleMaxLines = "3")).find((r) =>
            r.includes(".ytLockupMetadataViewModelHeadingReset :not(.ytLockupMetadataViewModelTitle) {"),
        );
        expect(rule).toBeDefined();
        expect(rule).toContain("-webkit-line-clamp: unset");
        expect(rule).toContain("max-height: none");
        expect(rule).toContain("overflow: visible");
        // * ! display IS part of the release: a block-level native clamp carrier makes the anchor's
        //   own clamp inert → truncation falls back to the inner level (mid-title ellipsis).
        expect(rule).toContain("display: inline");
        // * Standard trio + text-overflow (2026-11-18): a native `line-clamp`/`continue: auto` or a
        //   `text-overflow: ellipsis` on a run is NOT an alias of the -webkit-* pair.
        expect(rule).toContain("line-clamp: unset");
        expect(rule).toContain("continue: discard");
        expect(rule).toContain("block-ellipsis: auto");
        expect(rule).toContain("text-overflow: clip");
    });

    it("releases every ANCESTOR of the title inside the text column (unknown native wrapper)", () => {
        const rule = titleCss((s) => (s.titleMaxLines = "3")).find((r) =>
            r.includes(".ytLockupMetadataViewModelTextContainer [data-yt-tweaks-clamp-release]"),
        );
        expect(rule).toBeDefined();
        // * The anchor itself is excluded — it carries OUR clamp.
        expect(rule).toContain(":not(.ytLockupMetadataViewModelTitle)");
        expect(rule).toContain("-webkit-line-clamp: unset");
        expect(rule).toContain("line-clamp: unset");
        expect(rule).toContain("continue: discard");
        expect(rule).toContain("text-overflow: clip");
        expect(rule).toContain("max-height: none");
    });

    it("keeps exactly ONE clamp owner — the title anchor", () => {
        const css = titleCss((s) => (s.titleMaxLines = "2"));
        const clampRules = css.filter((r) => r.includes("-webkit-line-clamp: 2"));
        expect(clampRules).toHaveLength(1);
        expect(clampRules[0]).toContain(".ytLockupMetadataViewModelTitle {");
    });
});

/**
 * Tests for the centered-alignment CSS (bug #2): the axis is narrowed by the avatar (left) and the
 * menu button (right) plus YouTube's native title padding-right. Side widths are MEASURED per item
 * (`core/title-inset.ts`) and published as custom properties — the CSS pads with those variables
 * and keeps the clamp owner (the anchor) padding-free.
 */
describe("grid-styling centering CSS", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };

    const css = (overrides?: (s: StylingSettings) => void): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        overrides?.(s);
        return gridStylingFeature.pages.home!.css!(s, dummyCtx);
    };

    const insetVar = "var(--yt-tweaks-inset-left, 0px) var(--yt-tweaks-inset-right, 0px)";
    const headingPad = (rules: string[]): string | undefined =>
        rules.find((r) => r.includes(".ytLockupMetadataViewModelHeadingReset { padding-inline"));
    const rowPad = (rules: string[]): string | undefined =>
        rules.find((r) => r.includes(".ytContentMetadataViewModelMetadataRow { padding-inline"));
    const anchorZero = (rules: string[]): string | undefined =>
        rules.find((r) => r.includes(".ytLockupMetadataViewModelTitle, ") && r.includes("padding-inline: 0"));
    const containerZero = (rules: string[]): string | undefined =>
        rules.find((r) => r.includes("TextContainer { padding-left: 0"));

    it("pads title + meta with the measured inset variables (defaults: center/center)", () => {
        const rules = css();
        expect(headingPad(rules)).toContain(`padding-inline: ${insetVar}`);
        expect(headingPad(rules)).toContain("box-sizing: border-box");
        expect(rowPad(rules)).toContain(`padding-inline: ${insetVar}`);
        expect(rowPad(rules)).toContain("box-sizing: border-box");
        // * The clamp owner must carry NO horizontal inset (bug #2 quirk surface).
        expect(anchorZero(rules)).toContain("padding-inline: 0 !important");
        expect(anchorZero(rules)).toContain("margin-inline: 0 !important");
        expect(containerZero(rules)).toBeDefined();
    });

    it("never assumes side widths: no column-gap pin, no wrapper width pin, no preset padding", () => {
        const rules = css();
        expect(rules.find((r) => r.includes("column-gap: 0"))).toBeUndefined();
        expect(
            rules.find((r) => r.includes(".ytLockupMetadataViewModelMenuButton {") && r.includes("width:")),
        ).toBeUndefined();
        expect(rules.find((r) => r.includes("padding-inline-start"))).toBeUndefined();
    });

    it("pads only the centered block when the other alignment is not centered", () => {
        const metaOnly = css((s) => {
            s.titleAlign = "start";
            s.metaAlign = "center";
        });
        expect(headingPad(metaOnly)).toBeUndefined();
        expect(rowPad(metaOnly)).toBeDefined();

        const titleOnly = css((s) => {
            s.titleAlign = "center";
            s.metaAlign = "left";
        });
        expect(headingPad(titleOnly)).toBeDefined();
        expect(rowPad(titleOnly)).toBeUndefined();
        // * The native title padding is neutralized in BOTH centered cases.
        expect(anchorZero(titleOnly)).toBeDefined();
        expect(anchorZero(metaOnly)).toBeDefined();
    });

    it("emits nothing when neither alignment is centered", () => {
        const rules = css((s) => {
            s.titleAlign = "start";
            s.metaAlign = "left";
        });
        expect(headingPad(rules)).toBeUndefined();
        expect(rowPad(rules)).toBeUndefined();
        // * Left/start-aligned titles keep YouTube's native right padding (no button overlap).
        expect(anchorZero(rules)).toBeUndefined();
        expect(containerZero(rules)).toBeUndefined();
    });

    it("applies regardless of avatar/menu visibility (side widths are measured, not assumed)", () => {
        for (const mutate of [
            (s: StylingSettings) => (s.menuButton.visibility = "hidden"),
            (s: StylingSettings) => (s.menuButton.enabled = false),
            (s: StylingSettings) => (s.avatar.hide = false),
        ]) {
            const rules = css(mutate);
            expect(headingPad(rules)).toContain(`padding-inline: ${insetVar}`);
            expect(rowPad(rules)).toContain(`padding-inline: ${insetVar}`);
            expect(anchorZero(rules)).toBeDefined();
        }
    });
});

/**
 * Tests for the meta-line companion CSS (break box, views gap, delimiter displacement —
 * analysis 2026-10-24; marker-scoped adaptive mode 2026-11-18) AND the layout-independent
 * collab channel-name delimiter join. The DOM pass itself lives in meta-split.test.ts.
 */
describe("grid-styling meta line CSS", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };

    /** Row selector shared with the DOM pass. */
    const ROW_SEL = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";
    /** Split companion rules are marker-scoped — one-line mixed rows stay native. */
    const SPLIT_ROW = `${ROW_SEL}[data-yt-tweaks-metasplit]`;
    /** Temporary measurement state (mixed only). */
    const MEASURE_ROW = `${ROW_SEL}.yt-tweaks-measure`;

    /** Collab channel-name delimiter: next sibling is a channel name (no stats marker/LastPart). */
    const COLLAB_SEL =
        ".ytContentMetadataViewModelMetadataRow .ytContentMetadataViewModelDelimiter" +
        ":has(+ .ytContentMetadataViewModelMetadataText" +
        ":not(.ytContentMetadataViewModelMetadataTextLastPart)" +
        ":not([data-yt-tweaks-views]):not([data-yt-tweaks-date]))";

    const mixedCss = (overrides?: (s: StylingSettings) => void): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.metaLayout = "mixed";
        overrides?.(s);
        return gridStylingFeature.pages.home!.css!(s, dummyCtx);
    };

    const splitCss = (overrides?: (s: StylingSettings) => void): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.enabled = true;
        s.metaLayout = "split";
        overrides?.(s);
        return gridStylingFeature.pages.home!.css!(s, dummyCtx);
    };

    it("emits marker-scoped break box + views gap + delimiter displacement", () => {
        const css = splitCss();
        expect(css).toContain(`${SPLIT_ROW} .yt-tweaks-rowbreak { display: block !important; height: 0 !important; }`);
        expect(css).toContain(`${SPLIT_ROW} [data-yt-tweaks-views] { margin-inline-end: 16px !important; }`);
        expect(css).toContain(
            `${SPLIT_ROW} [data-yt-tweaks-views] + .ytContentMetadataViewModelDelimiter { display: none !important; }`,
        );
    });

    it("normalizes delimiter spacing inside split rows only (measured live: YT margin 4px/4px, empty multi-channel ones → ~8px double-space)", () => {
        const css = splitCss();
        // * Margins neutralized so delimiters only contribute their text content.
        expect(css).toContain(
            `${SPLIT_ROW} .ytContentMetadataViewModelDelimiter { margin: 0 !important; padding: 0 !important; }`,
        );
        // * EMPTY delimiters get a real space char — the join matches single-channel rows.
        expect(css).toContain(
            `${SPLIT_ROW} .ytContentMetadataViewModelDelimiter:empty::before { content: " " !important; }`,
        );
        // * No blanket (unscoped) neutralization — one-line mixed rows keep native stats spacing.
        expect(
            css.find((r) =>
                r.startsWith(".ytContentMetadataViewModelMetadataRow .ytContentMetadataViewModelDelimiter {"),
            ),
        ).toBeUndefined();
    });

    it("emits the gap from the preset map (tight 8 / relaxed 24)", () => {
        const tight = splitCss((s) => (s.metaStatsGap = "tight"));
        expect(tight).toContain(`${SPLIT_ROW} [data-yt-tweaks-views] { margin-inline-end: 8px !important; }`);
        const relaxed = splitCss((s) => (s.metaStatsGap = "relaxed"));
        expect(relaxed).toContain(`${SPLIT_ROW} [data-yt-tweaks-views] { margin-inline-end: 24px !important; }`);
    });

    it("emits the same marker-scoped companion rules for mixed (rows split dynamically) — but no unscoped stats rules", () => {
        const css = mixedCss();
        expect(css).toContain(`${SPLIT_ROW} .yt-tweaks-rowbreak { display: block !important; height: 0 !important; }`);
        expect(css).toContain(`${SPLIT_ROW} [data-yt-tweaks-views] { margin-inline-end: 16px !important; }`);
        // * Unscoped views gap would restyle one-line rows — must not exist.
        expect(css.find((r) => r.startsWith("[data-yt-tweaks-views]"))).toBeUndefined();
        expect(
            css.find((r) =>
                r.startsWith(".ytContentMetadataViewModelMetadataRow .ytContentMetadataViewModelDelimiter {"),
            ),
        ).toBeUndefined();
    });

    it("emits the measurement helper only for mixed (nowrap + max-content + hidden break)", () => {
        const mixed = mixedCss();
        expect(mixed).toContain(
            `${MEASURE_ROW} { width: max-content !important; min-width: 0 !important; max-width: none !important; }`,
        );
        expect(mixed).toContain(`${MEASURE_ROW}, ${MEASURE_ROW} * { white-space: nowrap !important; }`);
        expect(mixed).toContain(`${MEASURE_ROW} .yt-tweaks-rowbreak { display: none !important; }`);

        const split = splitCss();
        expect(split.find((r) => r.includes("yt-tweaks-measure"))).toBeUndefined();
    });

    it("normalizes the channel-name delimiter in BOTH layouts (mixed AND split)", () => {
        for (const css of [mixedCss(), splitCss()]) {
            expect(css).toContain(`${COLLAB_SEL} { margin: 0 !important; padding: 0 !important; }`);
            expect(css).toContain(`${COLLAB_SEL}:empty::before { content: " " !important; }`);
        }
    });

    it("forces inline flow for the row (never flex) while split is on", () => {
        const css = splitCss((s) => (s.metaAlign = "block"));
        const rowRule = css.find((r) => r.includes(".ytContentMetadataViewModelMetadataRow {"));
        expect(rowRule).toContain("display: block !important");
        expect(css.find((r) => r.includes("justify-content: space-between"))).toBeUndefined();
    });

    it("keeps the mixed flex base rule but the marker override forces inline flow for a dynamically split row", () => {
        const css = mixedCss((s) => (s.metaAlign = "block"));
        const baseRule = css.find((r) => r.startsWith(`${ROW_SEL} {`) && r.includes("justify-content: space-between"));
        expect(baseRule).toBeDefined();
        const markerRule = css.find((r) => r.startsWith(`${SPLIT_ROW} {`));
        expect(markerRule).toContain("display: block !important");
        expect(markerRule).toContain("text-align: left !important");
    });

    it('maps metaAlign "block" to start while split is on (no per-line meaning — user decision)', () => {
        const css = splitCss((s) => (s.metaAlign = "block"));
        const rowRule = css.find((r) => r.includes(".ytContentMetadataViewModelMetadataRow {"));
        expect(rowRule).toContain("text-align: left !important");
    });

    it("keeps metaAlign left/center/right semantics while split is on (both lines follow)", () => {
        const css = splitCss((s) => (s.metaAlign = "center"));
        const rowRule = css.find((r) => r.includes(".ytContentMetadataViewModelMetadataRow {"));
        expect(rowRule).toContain("text-align: center !important");
    });

    it("owns the split companion CSS + shared restore + measured-inset pass; the split DOM pass lives in the meta-split feature", () => {
        expect(gridStylingFeature.pages.home!.css).toBeDefined();
        expect(gridStylingFeature.pages.home!.restore).toBeDefined();
        // * The measured title-inset pass is a grid-styling run behavior (core/title-inset.ts).
        expect(gridStylingFeature.pages.home!.run).toBeDefined();
        expect(gridStylingFeature.liveApplyKeys).toContain("styling.metaLayout");
        expect(gridStylingFeature.liveApplyKeys).toContain("styling.metaStatsGap");
    });
});

/**
 * Tests for the menuButton CSS rework (2026-12-07 absolute-layout fix):
 * - the native wrapper is ABSOLUTE and the host is its containing block — position is emitted as
 *   top/bottom offsets, never `align-self` (inert on an out-of-flow wrapper),
 * - reserve is TextContainer padding (independent of visibility) with the native title padding
 *   zeroed, never `visibility:hidden` on the wrapper,
 * - visibility uses opacity/pointer-events (`visible` overrides the native show-on-hover class),
 * - sizing targets ONLY the <button>; the wrapper margin stays untouched.
 */
describe("grid-styling menuButton CSS", () => {
    const dummyCtx: PageCtx = {
        page: "home",
        locale: "de",
        settings: DEFAULT_SETTINGS,
    };

    const HOST = ".ytLockupMetadataViewModelHost";
    const WRAPPER = ".ytLockupMetadataViewModelMenuButton";
    const ITEM = ":is(.ytLockupViewModelHost, yt-lockup-view-model, ytd-rich-item-renderer)";
    const TEXT_CONTAINER = `${HOST} .ytLockupMetadataViewModelTextContainer`;
    const TITLE = `${HOST} .ytLockupMetadataViewModelTitle`;
    const TOP_RULE = `${HOST} ${WRAPPER} { position: absolute !important; left: auto !important; transform: none !important; top: -6px !important; bottom: auto !important; right: -10px !important; }`;
    const BOTTOM_RULE = `${HOST} ${WRAPPER} { position: absolute !important; left: auto !important; transform: none !important; top: auto !important; bottom: 0 !important; right: 0 !important; }`;

    const menuCss = (overrides: Partial<StylingSettings["menuButton"]> = {}): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        s.menuButton = { ...s.menuButton, ...overrides };
        // * Isolate from the curated forceEqualHeight block (it no longer targets the menu).
        s.forceEqualHeight = false;
        // * Isolate from the centered-alignment CSS (its zeroing rules also target the title).
        s.titleAlign = "start";
        s.metaAlign = "left";
        return gridStylingFeature.pages.home!.css!(s, dummyCtx);
    };

    it("positions the absolute wrapper against a relative host at the metadata top", () => {
        const css = menuCss({ position: "top" });
        expect(css).toContain(`${HOST} { position: relative !important; }`);
        expect(css).toContain(TOP_RULE);
        expect(css.some((r) => r.includes("align-self"))).toBe(false);
    });

    it("positions the absolute wrapper at the metadata bottom", () => {
        const css = menuCss({ position: "bottom" });
        expect(css).toContain(`${HOST} { position: relative !important; }`);
        expect(css).toContain(BOTTOM_RULE);
        expect(css.some((r) => r.includes("align-self"))).toBe(false);
    });

    it("reserves the top footprint via text padding and zeroes the native title padding", () => {
        const css = menuCss({ visibility: "visible", position: "top", reserveSpace: true });
        expect(css).toContain(`${TEXT_CONTAINER} { padding-right: 28px !important; }`);
        expect(css).toContain(`${TITLE} { padding-right: 0 !important; }`);
    });

    it("reserves the full bottom footprint (button size + 2px gap)", () => {
        const css = menuCss({ visibility: "visible", position: "bottom", reserveSpace: true });
        expect(css).toContain(`${TEXT_CONTAINER} { padding-right: 38px !important; }`);
        expect(css).toContain(`${TITLE} { padding-right: 0 !important; }`);
    });

    it("scales the reserve with the preset size", () => {
        const top = menuCss({ size: "xlarge", position: "top", reserveSpace: true });
        expect(top).toContain(`${TEXT_CONTAINER} { padding-right: 32px !important; }`);
        const bottom = menuCss({ size: "medium", position: "bottom", reserveSpace: true });
        expect(bottom).toContain(`${TEXT_CONTAINER} { padding-right: 26px !important; }`);
    });

    it("reserves in every visibility state", () => {
        for (const visibility of ["visible", "hidden", "hover"] as const) {
            const css = menuCss({ visibility, reserveSpace: true });
            expect(css, visibility).toContain(`${TEXT_CONTAINER} { padding-right: 28px !important; }`);
        }
        const off = menuCss({ visibility: "visible", reserveSpace: false });
        expect(off.find((r) => r.includes(`${TEXT_CONTAINER} { padding-right`))).toBeUndefined();
    });

    it("forces the visible button against the native show-on-hover class", () => {
        const css = menuCss({ visibility: "visible" });
        expect(css).toContain(`${HOST} ${WRAPPER} { opacity: 1 !important; pointer-events: auto !important; }`);
    });

    it("hides the button with display:none (never visibility)", () => {
        const css = menuCss({ visibility: "hidden" });
        expect(css).toContain(`${HOST} ${WRAPPER} { display: none !important; }`);
        expect(css.some((r) => r.includes("visibility: hidden"))).toBe(false);
    });

    it("uses opacity + pointer-events for hover-only and reveals on card hover/focus", () => {
        const css = menuCss({ visibility: "hover" });
        expect(css).toContain(
            `${HOST} ${WRAPPER} { opacity: 0 !important; pointer-events: none !important; transition: opacity .2s !important; }`,
        );
        expect(css).toContain(
            `${ITEM}:is(:hover, :focus-within) ${WRAPPER}, ${WRAPPER}:focus-within { opacity: 1 !important; pointer-events: auto !important; }`,
        );
    });

    it("keeps the hover-only button reachable on no-hover devices", () => {
        const fallback = menuCss({ visibility: "hover" }).find((r) => r.startsWith("@media (hover: none)"));
        expect(fallback).toBeDefined();
        expect(fallback).toContain(`${HOST} ${WRAPPER} { opacity: 1 !important; pointer-events: auto !important; }`);
    });

    it("emits no menu rules when menuButton is disabled", () => {
        const css = menuCss({ enabled: false });
        expect(css.find((r) => r.includes("MenuButton"))).toBeUndefined();
    });

    it("sizes the button to the preset and zeroes padding with border-radius 50%", () => {
        const css = menuCss({ size: "large" });
        const btn = css.find((r) => r.includes("button.ytSpecButtonShapeNextIconButton {"));
        expect(btn).toBeDefined();
        expect(btn).toContain("width: 32px");
        expect(btn).toContain("height: 32px");
        expect(btn).toContain("padding: 0 !important");
        expect(btn).toContain("border-radius: 50% !important");
    });

    it("emits no size rule for the native default size", () => {
        const css = menuCss({ size: "default" });
        expect(css.find((r) => r.includes("button.ytSpecButtonShapeNextIconButton {"))).toBeUndefined();
        expect(css.find((r) => r.includes("MenuButton") && r.includes("width: 36px"))).toBeUndefined();
    });

    it("scales the icon at the native 1:1.5 ratio", () => {
        const css = menuCss({ size: "large" });
        const icon = css.find((r) => r.includes(".ytSpecButtonShapeNextIcon {"));
        expect(icon).toBeDefined();
        expect(icon).toContain("calc(32px / 1.5)");
    });

    it("rotates the icon for the horizontal arrangement", () => {
        const css = menuCss({ arrangement: "horizontal" });
        expect(
            css.find((r) => r.includes(".ytSpecButtonShapeNextIcon {") && r.includes("rotate(90deg)")),
        ).toBeDefined();
        expect(menuCss({ arrangement: "vertical" }).some((r) => r.includes("rotate(90deg)"))).toBe(false);
    });

    it("never overrides the wrapper margin (no jumping into the corner)", () => {
        const css = menuCss({ position: "bottom", size: "xlarge" });
        expect(css.some((r) => r.startsWith(`${HOST} ${WRAPPER} {`) && r.includes("margin"))).toBe(false);
    });

    it("covers the feedback layer absolutely and round", () => {
        const css = menuCss({ size: "medium" });
        const feedback = css.find((r) => r.includes("yt-touch-feedback-shape {"));
        expect(feedback).toBeDefined();
        expect(feedback).toContain("position: absolute !important");
        expect(feedback).toContain("inset: 0 !important");
        expect(feedback).toContain("border-radius: 50% !important");
    });
});

/**
 * Menu-only dispatch on non-grid lockup surfaces. Watch/search/history must receive the 3-dot
 * settings but never the grid typography/avatar rules.
 */
describe("grid-styling page scopes", () => {
    const ctx = (page: PageCtx["page"]): PageCtx => ({
        page,
        locale: "de",
        settings: DEFAULT_SETTINGS,
    });

    const cssFor = (page: PageCtx["page"], mutate: (s: StylingSettings) => void = () => {}): string[] => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        mutate(s);
        return gridStylingFeature.pages[page]!.css!(s, ctx(page));
    };

    const hasTitle = (css: string[]): boolean => css.some((r) => r.includes(".ytLockupMetadataViewModelTitle"));
    const hasMenu = (css: string[]): boolean => css.some((r) => r.includes("MenuButton"));

    it("keeps full grid styling on home", () => {
        const css = cssFor("home");
        expect(hasTitle(css)).toBe(true);
        expect(hasMenu(css)).toBe(true);
    });

    it("emits menu-only CSS on watch, search and history", () => {
        for (const page of ["watch", "search", "history"] as const) {
            const css = cssFor(page);
            expect(hasTitle(css), page).toBe(false);
            expect(hasMenu(css), page).toBe(true);
        }
    });

    it("applies menu settings off-grid even when styling.enabled is false", () => {
        const css = cssFor("watch", (s) => {
            s.enabled = false;
        });
        expect(hasMenu(css)).toBe(true);
        expect(hasTitle(css)).toBe(false);
    });

    it("drops menu CSS off-grid when zones.metaRow is off", () => {
        const s = structuredClone(DEFAULT_SETTINGS.styling) as StylingSettings;
        const pageCtx: PageCtx = {
            ...ctx("watch"),
            settings: {
                ...DEFAULT_SETTINGS,
                zones: { ...DEFAULT_SETTINGS.zones, metaRow: false },
            },
        };
        expect(gridStylingFeature.pages.watch!.css!(s, pageCtx)).toEqual([]);
    });
});

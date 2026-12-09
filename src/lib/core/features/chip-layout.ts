import {
    CHIP_SIZE_CUSTOM_DEFAULT,
    CHIP_SIZE_CUSTOM_MAX,
    CHIP_SIZE_CUSTOM_MIN,
    type ChipAlign,
    type ChipSize,
} from "../settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: chip-layout — shared stack-layout + chip-size CSS for YouTube chip bars
// ─────────────────────────────────────────────────────────────────────────────
// * CSS override that replaces YouTube's horizontal carousel chip bar with a wrapping flex list.
//   Used by feed-chips (home), watch-chips (watch) and channel-chips (channel). The inner IDs
//   (`#scroll-container`, `#chips`, `#left-arrow`, `#right-arrow`) are identical across the bars —
//   only the outer bar container + the flex-row element differ:
//     - Home:     bar = `ytd-feed-filter-chip-bar-renderer`, row = `#chips-content`
//     - Watch:    bar = `yt-related-chip-cloud-renderer yt-chip-cloud-renderer`, row = `#container`
//     - Channel:  pending fixture capture (channel-chips emits both documented structures)
//   The chips themselves (`yt-chip-cloud-chip-renderer`) are the same element on all pages.
//
// * Two stack variants (live DOM 2026-11-23, home + watch):
//     - "flow" (watch/channel): the bar's content is in flow → `height:auto` grows the bar and
//       pushes the grid down.
//     - "fixed-overlay" (home): the visible bar (`#chips-wrapper`) is `position:fixed` and
//       contributes NO flow height. The bar's native 56px height is the only grid reservation, so
//       `height:auto` would collapse it to 0 and the grid would slide under the fixed bar. The
//       height is therefore supplied as a measured inline custom property
//       (`--yt-tweaks-chip-bar-h`, set by `feed-chips`'s run pass) with the native 56px fallback —
//       the variable survives the pre-measurement window without a layout jump.
//
// * State markers (active vs. inactive) are expressed by BOTH host attributes and the inner
//   surface classes. YouTube's renderer puts `.ytChipShapeActive` / `.ytChipShapeInactive` on the
//   visible surface (docs: verified for home 2026-08-26, mirrored by watch), so the classes are
//   the primary marker and `[selected]` / `.iron-selected` / `[aria-selected="true"]` on the chip
//   host are the fallback. The inactive selector explicitly excludes `.ytChipShapeActive`:
//   otherwise a class-only active chip would be recolored by the inactive rule (later rule, same
//   specificity).
//
// * YT-native carousel (verified via live-DOM dumps 2026-08-28, home + watch): the flex-row
//   element (flex row, relative) holds `#scroll-container` (fixed width, `overflow:hidden`,
//   `white-space:nowrap`) which clips the wider `#chips` row (`inline-block`,
//   `white-space:nowrap`, inline `transform:translateX()`). `#left-arrow`/`#right-arrow` are
//   `position:absolute`, toggled via `display` (set by YT from the `at-start`/`at-end` attributes).
//
// * Stack override (dense, not one-per-line): `#chips` becomes `display:flex; flex-wrap:wrap` so
//   chips flow left→right and wrap to the next line only when the row is full — multiple chips
//   per line when they fit. `!important` beats YT's inline `transform` + `nowrap`. `align`
//   aligns each wrapped line (`justify-content`; `left` is the flex default and emits nothing).

/** Chip custom-element selector (shared by all chip-bar features). */
export const CHIP_SEL = "yt-chip-cloud-chip-renderer";

/**
 * Inline custom property that carries the measured height of the home chip bar (px).
 *
 * ! ADR 0001 deviation (same as `title-inset`'s `--yt-tweaks-inset-*`): a measured length cannot
 *   travel in a marker attribute, so the value is an inline custom property. The marker attribute
 *   on the same element only mirrors the raw measurement for debugging/restore discovery.
 */
export const CHIP_BAR_HEIGHT_PROP = "--yt-tweaks-chip-bar-h";

/**
 * Inline custom property carrying the home masthead-backdrop height (px).
 *
 * * `stack` sticky writes the bar wrapper's viewport bottom (masthead + wrapped rows) so the
 *   `#frosted-glass` masks content behind every sticky row.
 * * `scroll` writes the masthead height so the backdrop never veils content after the bar
 *   scrolled away.
 * ! The value is a custom property, not an inline `height`: the float-guide rule
 *   `ytd-app:has(tp-yt-app-drawer#guide[opened]) #frosted-glass` must keep winning by
 *   specificity while the drawer is open.
 */
export const GLASS_HEIGHT_PROP = "--yt-tweaks-glass-h";

/**
 * Native home chip-bar height in px — fallback only, used until the first measurement lands.
 *
 * * Measured 2026-11-23 (home, standard layout): bar `height:56px`, `#chips-wrapper` h=56.
 */
export const CHIP_BAR_NATIVE_HEIGHT_PX = 56;

/** Explicit chip-size declarations; `standard` and `custom` are handled by `chipSizeCss`. */
const CHIP_SIZE_CSS: Record<Exclude<ChipSize, "standard" | "custom">, string> = {
    small: "height:24px !important; min-height:24px !important; font-size:12px !important;",
    large: "height:40px !important; min-height:40px !important; font-size:16px !important;",
};

/**
 * Clamps a custom chip height into the shipped range.
 *
 * * Imported/remote settings can bypass the stepper, so the CSS builder clamps defensively.
 *
 * @param value - Raw configured height in px.
 * @returns The clamped, rounded height (default when the value is not finite).
 */
function customChipHeight(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return CHIP_SIZE_CUSTOM_DEFAULT;
    return Math.round(Math.min(CHIP_SIZE_CUSTOM_MAX, Math.max(CHIP_SIZE_CUSTOM_MIN, value)));
}

/**
 * Builds the explicit chip-size rule for a chip selector.
 *
 * * `custom` sets only the height (`height` + `min-height`) — the font size stays YouTube-native
 *   (deliberate: no derived magic-number formula).
 *
 * @param chipSelector - Full selector of the chip surface (e.g. `yt-chip-cloud-chip-renderer
 *                       .ytChipShapeChip`, optionally scoped).
 * @param size         - The configured chip size; `standard` emits no rule.
 * @param customPx     - Custom height in px (only used for `size === "custom"`).
 * @returns The CSS rule string, or null for `standard`.
 */
export function chipSizeCss(chipSelector: string, size: ChipSize, customPx?: number): string | null {
    if (size === "standard") return null;
    if (size === "custom") {
        const px = customChipHeight(customPx);
        return `${chipSelector} { height:${px}px !important; min-height:${px}px !important; }`;
    }
    return `${chipSelector} { ${CHIP_SIZE_CSS[size]} }`;
}

/** Options for the shared chip color + size CSS builder. */
export interface ChipColorCssOpts {
    /** Outer scope prefix (e.g. `yt-related-chip-cloud-renderer`); empty = page-wide. */
    scope?: string;
    /** Chip custom element; defaults to `CHIP_SEL`. */
    chip?: string;
    /** Visible chip surface inside the chip element; defaults to `.ytChipShapeChip`. */
    surface?: string;
    /** Resolved active background color; null = no override. */
    active: string | null;
    /** Active text color; empty = keep YouTube's native text color. */
    activeText: string;
    /** Resolved inactive background color; null = no override. */
    inactive: string | null;
    /** Inactive text color; empty = keep YouTube's native text color. */
    inactiveText: string;
    /** Explicit chip size; `standard` emits no rule. */
    size: ChipSize;
    /** Custom chip height in px (only used for `size === "custom"`). */
    sizePx?: number;
}

/**
 * Builds the shared chip color + size rules (active → inactive → size).
 *
 * * One implementation for all chip-bar features (home, watch, channel): they differ only in
 *   the outer scope and the layout selectors, never in how a chip surface is colored.
 *
 * @param opts - Scope, selectors, resolved colors, text colors and chip size.
 * @returns CSS rule strings in a stable order (active, inactive, size).
 */
export function chipColorCss(opts: ChipColorCssOpts): string[] {
    const {
        scope = "",
        chip = CHIP_SEL,
        surface = ".ytChipShapeChip",
        active,
        activeText,
        inactive,
        inactiveText,
        size,
        sizePx,
    } = opts;
    const prefix = scope ? `${scope} ` : "";
    const rules: string[] = [];
    if (active) {
        const selector = [
            `${prefix}${chip}[selected] ${surface}`,
            `${prefix}${chip}.iron-selected ${surface}`,
            `${prefix}${chip}[aria-selected="true"] ${surface}`,
            `${prefix}${chip} ${surface}.ytChipShapeActive`,
        ].join(", ");
        rules.push(
            `${selector}` +
                ` { background-color:${active} !important;${activeText ? ` color:${activeText} !important;` : ""} }`,
        );
    }
    if (inactive) {
        const selector = [
            `${prefix}${chip} ${surface}.ytChipShapeInactive`,
            `${prefix}${chip}:not([selected]):not(.iron-selected):not([aria-selected="true"]) ` +
                `${surface}:not(.ytChipShapeActive)`,
        ].join(", ");
        rules.push(
            `${selector}` +
                ` { background-color:${inactive} !important;${inactiveText ? ` color:${inactiveText} !important;` : ""} }`,
        );
    }
    const sizeRule = chipSizeCss(`${prefix}${chip} ${surface}`, size, sizePx);
    if (sizeRule) rules.push(sizeRule);
    return rules;
}

/** Options for the stack-layout CSS builder. */
export interface StackLayoutOpts {
    /** The bar-container selector prefix (e.g. `ytd-feed-filter-chip-bar-renderer`). */
    bar: string;
    /** The flex-row element that holds the arrows + scroll-container (e.g. `#chips-content`). */
    row: string;
    /** Per-line chip alignment; `left` (default) keeps the flex default and emits no rule. */
    align?: ChipAlign;
    /**
     * Bar box-model variant.
     *
     * - `flow` (default): the bar's content is in flow; `height:auto` grows it.
     * - `fixed-overlay`: the bar hosts a `position:fixed` wrapper (home); the height comes from
     *   {@link CHIP_BAR_HEIGHT_PROP} and the chips row must be width-constrained to wrap.
     * - `flow-unfixed`: home `scroll` mode — the wrapper is put back into flow, so `height:auto`
     *   reserves the wrapped rows and the whole bar scrolls away with the page.
     */
    variant?: "flow" | "fixed-overlay" | "flow-unfixed";
}

/**
 * Builds the stack-layout CSS rules for a chip bar.
 *
 * @param opts - The bar + row selectors, alignment and the box-model variant.
 * @returns CSS rule strings for the stack layout (6 for `flow`, 7 for `fixed-overlay`/`flow-unfixed`).
 */
export function stackLayoutCss(opts: StackLayoutOpts): string[] {
    const { bar, row, align = "left", variant = "flow" } = opts;
    const fixedOverlay = variant === "fixed-overlay";
    const unfixed = variant === "flow-unfixed";
    const homeVariant = fixedOverlay || unfixed;
    const justify =
        align === "center"
            ? " justify-content:center !important;"
            : align === "right"
              ? " justify-content:flex-end !important;"
              : "";
    // * Home sticky: the fixed wrapper is out of flow → only the JS-measured property can reserve
    //   the wrapped height. Watch/channel and home `scroll`: the native content is in flow →
    //   height:auto is enough.
    const barHeight = fixedOverlay
        ? `${bar} { height:var(${CHIP_BAR_HEIGHT_PROP}, ${CHIP_BAR_NATIVE_HEIGHT_PX}px) !important; }`
        : `${bar} { height:auto !important; }`;
    // * Home only: a fixed height/wrapper would clip or detach the wrapped rows. Sticky keeps the
    //   native fixed wrapper; scroll puts it back into flow so the bar leaves the viewport.
    const wrapperHeight = fixedOverlay
        ? [`${bar} #chips-wrapper { height:auto !important; min-height:0 !important; }`]
        : unfixed
          ? [
                `${bar} #chips-wrapper { position:static !important; height:auto !important;` +
                    ` min-height:0 !important; }`,
            ]
          : [];
    const widthFix = homeVariant ? " width:100% !important; min-width:0 !important; max-width:100% !important;" : "";
    const chipShrink = homeVariant ? " flex:0 0 auto !important;" : "";
    return [
        barHeight,
        ...wrapperHeight,
        `${bar} ${row} { flex-direction:column !important; }`,
        `${bar} #scroll-container { overflow:visible !important; height:auto !important; white-space:normal !important; }`,
        `${bar} #chips { transform:none !important; white-space:normal !important; display:flex !important; flex-wrap:wrap !important;${widthFix}${justify} }`,
        `${bar} #left-arrow, ${bar} #right-arrow { display:none !important; }`,
        // * Dense spacing: YT's chip margin (0 8px 8px 0) is sized for the single-row carousel;
        //   in the wrapped list it makes rows too airy. Tighten to 0 4px 4px 0.
        `${bar} ${CHIP_SEL} { margin: 0 4px 4px 0 !important;${chipShrink} }`,
    ];
}

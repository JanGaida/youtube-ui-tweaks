import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import {
    DEFAULT_SETTINGS,
    META_SIZE_MAX,
    META_SIZE_MIN,
    META_SPACING_MAX,
    META_SPACING_MIN,
    TITLE_LINE_HEIGHT_RATIO,
    TITLE_SIZE_MAX,
    TITLE_SIZE_MIN,
    type StylingSettings,
} from "../settings";
import { MEASURE_CLASS, ROWBREAK_CLASS, ROW_MARKER, restoreMetaSplit } from "../meta-split";
import { INSET_LEFT_PROP, INSET_RIGHT_PROP, restoreTitleInset, runTitleInset } from "../title-inset";
import { createMeasureGate } from "../layout-version";
import { normalizeAlign, normalizeMaxLines } from "../css-safety";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: grid-styling feature — title/meta/avatar/menuButton CSS for video lockups
// ─────────────────────────────────────────────────────────────────────────────
// * Emits CSS for grid-item metadata styling (title size/align, meta size/align, avatar
//   size/hide, menu-button visibility/size/arrangement/position/reserve). Full styling applies on
//   grid-bearing pages (home, subscriptions, channel); watch/search/history get menu-button CSS only.
//
// * Typography (ADR 0006 / design-contracts.md): font-size is a numeric rem value from the stepper; the
//   line-height stays COUPLED and derived (title × 1.37 rounded to 0.05rem, meta × 1.0), so a
//   numeric size cannot produce a pathological pair or break the line-clamp / min-height-calc
//   invariants. metaSpacing (padding-top) is a numeric rem value.

/**
 * Rounds a rem value to the nearest 0.05 step and two decimals.
 *
 * @param value - Raw rem number.
 * @returns The rounded rem number.
 */
function roundToLineHeightStep(value: number): number {
    return Number((Math.round(value / 0.05) * 0.05).toFixed(2));
}

/**
 * Derives the title line-height from its font-size.
 *
 * * Ratio 1.37 reproduces every legacy preset exactly (1.1→1.5, 1.2→1.65, 1.35→1.85,
 *   1.5→2.05, 1.65→2.25) and is always ≥ 1, so the coupled pair stays safe.
 *
 * @param fontSize - Title font-size in rem.
 * @returns The derived line-height in rem.
 */
export function titleLineHeightRem(fontSize: number): number {
    return Math.max(fontSize, roundToLineHeightStep(fontSize * TITLE_LINE_HEIGHT_RATIO));
}

/**
 * Derives the meta line-height from its font-size (ratio 1.0).
 *
 * @param fontSize - Meta font-size in rem.
 * @returns The derived line-height in rem.
 */
export function metaLineHeightRem(fontSize: number): number {
    return fontSize;
}

/**
 * Formats a rem number for CSS (`1.35` → `"1.35rem"`, no trailing zeros).
 *
 * @param value - Rem number.
 * @returns The CSS length string.
 */
export function formatRem(value: number): string {
    return `${Number(value.toFixed(2))}rem`;
}

/** Valid values for the meta line-layout enum. */
const LAYOUT_PRESETS = ["mixed", "split"] as const;
/** Valid values for the line-2 views↔date gap enum. */
const STATS_GAP_PRESETS = ["tight", "normal", "relaxed"] as const;
/** Valid `styling.titleAlign` values (catalog `TITLE_ALIGN`). */
const TITLE_ALIGN_PRESETS = ["start", "center", "end", "justify"] as const;
/** Valid `styling.metaAlign` values (catalog `META_ALIGN`). */
const META_ALIGN_PRESETS = ["left", "center", "right", "block"] as const;

/**
 * Views↔date gap preset in line 2 (only `metaLayout:"split"`).
 *
 * User decision 2026-10-24 (POC dev/poc/meta-row-split.poc.html): normal = 16px.
 */
export const STATS_GAP_MAP: Record<(typeof STATS_GAP_PRESETS)[number], string> = {
    tight: "8px",
    normal: "16px",
    relaxed: "24px",
};

/**
 * Validates the styling slice: numeric typography ranges + enum fields.
 *
 * @param slice - The styling settings slice.
 * @returns Validation errors (empty when all valid).
 */
function validateStyling(slice: unknown): ValidationError[] {
    const s = slice as StylingSettings;
    const errors: ValidationError[] = [];
    const rangeChecks: { path: string; value: unknown; min: number; max: number }[] = [
        { path: "styling.titleSize", value: s.titleSize, min: TITLE_SIZE_MIN, max: TITLE_SIZE_MAX },
        { path: "styling.metaSize", value: s.metaSize, min: META_SIZE_MIN, max: META_SIZE_MAX },
        { path: "styling.metaSpacing", value: s.metaSpacing, min: META_SPACING_MIN, max: META_SPACING_MAX },
    ];
    for (const c of rangeChecks) {
        if (typeof c.value !== "number" || !Number.isFinite(c.value)) {
            errors.push({ path: c.path, message: "Number expected" });
        } else if (c.value < c.min) {
            errors.push({ path: c.path, message: `Value less than ${c.min}` });
        } else if (c.value > c.max) {
            errors.push({ path: c.path, message: `Value greater than ${c.max}` });
        }
    }
    const enumChecks: { path: string; value: unknown; allowed: readonly string[] }[] = [
        { path: "styling.metaLayout", value: s.metaLayout, allowed: LAYOUT_PRESETS },
        { path: "styling.metaStatsGap", value: s.metaStatsGap, allowed: STATS_GAP_PRESETS },
        { path: "styling.menuButton.visibility", value: s.menuButton.visibility, allowed: MENU_VISIBILITY_VALUES },
        { path: "styling.menuButton.size", value: s.menuButton.size, allowed: MENU_SIZE_VALUES },
        { path: "styling.menuButton.arrangement", value: s.menuButton.arrangement, allowed: MENU_ARRANGEMENT_VALUES },
        { path: "styling.menuButton.position", value: s.menuButton.position, allowed: MENU_POSITION_VALUES },
    ];
    for (const c of enumChecks) {
        if (!c.allowed.includes(c.value as string)) {
            errors.push({ path: c.path, message: `Must be one of: ${c.allowed.join(", ")}` });
        }
    }
    return errors;
}

/** Avatar size label → pixel value map. */
const AVATAR_SIZE_MAP: Record<string, string> = {
    xsmall: "20px",
    small: "28px",
    medium: "36px",
    large: "48px",
    xlarge: "64px",
};

/** Menu-button size label → button click-area pixel map (icon scales at native 1:1.5 ratio). */
const MENU_BUTTON_SIZE_MAP: Record<string, string> = {
    xsmall: "16px",
    small: "20px",
    medium: "24px",
    large: "32px",
    xlarge: "40px",
};

/** Allowed menu-button size values, including the native `default` sentinel. */
const MENU_SIZE_VALUES = ["default", ...Object.keys(MENU_BUTTON_SIZE_MAP)] as const;

/** Allowed menu-button enum values (validated on import, normalized again in the CSS builder). */
const MENU_VISIBILITY_VALUES = ["visible", "hidden", "hover"] as const;
const MENU_ARRANGEMENT_VALUES = ["vertical", "horizontal"] as const;
const MENU_POSITION_VALUES = ["top", "bottom"] as const;

const MENU_HOST = ".ytLockupMetadataViewModelHost";
const MENU_WRAPPER = ".ytLockupMetadataViewModelMenuButton";
const MENU_BUTTON = `${MENU_WRAPPER} button.ytSpecButtonShapeNextIconButton`;
const MENU_ICON = `${MENU_BUTTON} .ytSpecButtonShapeNextIcon`;
/** Hover/focus reveal container: grid cell, watch item wrapper or inner lockup host. */
const MENU_ITEM = ":is(.ytLockupViewModelHost, yt-lockup-view-model, ytd-rich-item-renderer)";
const MENU_REVEAL = `${MENU_ITEM}:is(:hover, :focus-within) ${MENU_WRAPPER}`;

/** Shared selector prefix for the live lockup metadata host (both classes sit on the host). */
const TITLE_PREFIX = ".ytLockupMetadataViewModelStandard.ytLockupMetadataViewModelRichGridLegacyTypography";

/**
 * Collab channel-name delimiter ("A und B") — layout-independent join rule.
 *
 * * The delimiter whose NEXT sibling is a channel-name text: no views marker, no date marker,
 *   and not YouTube's `MetadataTextLastPart` (the date unit). The views↔date delimiter is a
 *   different semantic separator and keeps YouTube's native spacing (user decision 2026-11-18).
 * ? Structural `:has(+ …)`: if YouTube places an icon between delimiter and name the rule
 *   falls back to native spacing — graceful, no layout break.
 */
const COLLAB_DELIMITED =
    ".ytContentMetadataViewModelMetadataRow .ytContentMetadataViewModelDelimiter" +
    ":has(+ .ytContentMetadataViewModelMetadataText" +
    ":not(.ytContentMetadataViewModelMetadataTextLastPart)" +
    ":not([data-yt-tweaks-views]):not([data-yt-tweaks-date]))";

/** Metadata row selector shared with the meta-split DOM pass. */
const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";

/** Split state is marker-driven: only rows the pass actually split get the companion CSS. */
const SPLIT_ROW = `${ROW_SELECTOR}[${ROW_MARKER}]`;

/** Temporary measurement state (metaLayout:"mixed" only). */
const MEASURE_ROW = `${ROW_SELECTOR}.${MEASURE_CLASS}`;

/**
 * Marker set on every element BETWEEN the text container and the title anchor.
 *
 * * Replaces the old `:has(.ytLockupMetadataViewModelTitle)` catch-all: `:has()` invalidates
 *   the whole card subtree on every class/attribute flip (YouTube toggles hover classes), which
 *   produced style-recalc waves while hovering the grid. The marker is written once per layout
 *   version and costs a plain attribute-selector match afterwards.
 */
const CLAMP_RELEASE_ATTR = "data-yt-tweaks-clamp-release";

/** Text column that bounds the clamp-chain levels (the container itself keeps YouTube's box). */
const CLAMP_CONTAINER_SELECTOR = ".ytLockupMetadataViewModelTextContainer";

/** Gate for the clamp-chain marking pass (shares the layout invalidation token). */
const clampReleaseGate = createMeasureGate(1500);

/**
 * Builds the title + meta CSS rules from the styling slice.
 *
 * @param s - The styling settings slice.
 * @returns CSS rule strings.
 */
function titleMetaCss(s: StylingSettings): string[] {
    if (!s.enabled) return [];
    const titleSize = Number.isFinite(s.titleSize) ? s.titleSize : DEFAULT_SETTINGS.styling.titleSize;
    const metaSize = Number.isFinite(s.metaSize) ? s.metaSize : DEFAULT_SETTINGS.styling.metaSize;
    const metaSpacing = Number.isFinite(s.metaSpacing) ? s.metaSpacing : DEFAULT_SETTINGS.styling.metaSpacing;
    const titleFontSize = formatRem(titleSize);
    const titleLineHeight = formatRem(titleLineHeightRem(titleSize));
    const metaFontSize = formatRem(metaSize);
    const metaLineHeight = formatRem(metaLineHeightRem(metaSize));
    const metaPaddingTop = formatRem(metaSpacing);
    /* * CSS boundary: the stored values are interpolated verbatim into declarations. The
         normalizers whitelist/clamp first, so junk from a hand-edited import can never emit an
         invalid rule. Valid panel values pass through unchanged. */
    const titleAlign = normalizeAlign(s.titleAlign, TITLE_ALIGN_PRESETS, "center");
    const metaAlign = normalizeAlign(s.metaAlign, META_ALIGN_PRESETS, "center");
    const titleMaxLines = normalizeMaxLines(s.titleMaxLines);
    const rules: string[] = [
        `${TITLE_PREFIX} .ytLockupMetadataViewModelTextContainer { width: 100% !important; }`,
        `${TITLE_PREFIX} .ytLockupMetadataViewModelHeadingReset, ${TITLE_PREFIX} .ytLockupMetadataViewModelTitle, ${TITLE_PREFIX} .ytLockupMetadataViewModelTitle .ytAttributedStringHost { text-align: ${titleAlign} !important; }`,
        // ! SINGLE clamp owner (bug #1) — and the ONLY element of the chain with zero horizontal
        //   inset. The live DOM wraps the title in h3.ytLockupMetadataViewModelHeadingReset and the
        //   text in span.ytAttributedStringHost; YouTube clamps/clips ABOVE the anchor
        //   (LegacyTypography ≈ 2 lines) and may clamp the inner span too. A native clamp anywhere
        //   earlier in the chain cuts long titles an ellipsis early ("can occur" = only titles
        //   above the native line count). Everything below the heading is released wholesale, so a
        //   new intermediate wrapper YouTube adds cannot reintroduce a clamp.
        `${TITLE_PREFIX} .ytLockupMetadataViewModelHeadingReset { -webkit-line-clamp: unset !important; line-clamp: unset !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; max-height: none !important; overflow: visible !important; display: block !important; height: auto !important; }`,
        // ! Every ANCESTOR of the title inside the text column is released too — YouTube may put the
        //   native clamp on a wrapper we do not name (measured 2026-11-18: the artifact survives even
        //   though our clamp is correct, so a level we never touch must be truncating). The anchor is
        //   excluded: it carries OUR clamp. The set is marked by markClampRelease() — a `:has()`
        //   catch-all was removed because it re-invalidates every card subtree on hover-class flips.
        `${TITLE_PREFIX} .ytLockupMetadataViewModelTextContainer [${CLAMP_RELEASE_ATTR}]:not(.ytLockupMetadataViewModelTitle) { -webkit-line-clamp: unset !important; line-clamp: unset !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; max-height: none !important; overflow: visible !important; }`,
        // ! display is part of the release: YouTube's native clamp carrier is a BLOCK-LEVEL
        //   -webkit-box. A block-level child makes the anchor's own clamp inert (the anchor then
        //   lays out all lines and truncation falls back to the inner level = the mid-title
        //   ellipsis). Only inline-level descendants let the anchor see and clamp the line boxes.
        //   text-overflow: clip + the standard clamp trio close the engine gap: `line-clamp` /
        //   `continue` are NOT aliases of `-webkit-line-clamp` in every engine, so resetting only the
        //   -webkit-* pair leaves a native `line-clamp` + `continue: auto` alive — the exact
        //   "ellipsis mid-word, text continues below" pattern reported on 2026-11-18.
        `${TITLE_PREFIX} .ytLockupMetadataViewModelHeadingReset :not(.ytLockupMetadataViewModelTitle) { -webkit-line-clamp: unset !important; line-clamp: unset !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; max-height: none !important; overflow: visible !important; display: inline !important; }`,
        `${TITLE_PREFIX} .ytLockupMetadataViewModelTitle .ytAttributedStringHost { -webkit-line-clamp: unset !important; line-clamp: unset !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; max-height: none !important; overflow: visible !important; display: inline !important; padding-inline: 0 !important; margin-inline: 0 !important; }`,
        // * Clamp chain (bug #2): the CLAMP COUNT owns the height. A `max-height` that resolves
        //   against a different line-box height than the clamp counts cuts at an earlier boundary —
        //   that is exactly the "random character reduced / ellipsis mid-title" report. YouTube's
        //   native anchor max-height must still be overridden explicitly (`max-height: none`), or it
        //   would come back and clip early again: the released h3/span levels only kill the clamps
        //   ABOVE and BELOW the anchor.
        //   "99" (all lines) releases the clamp entirely (block flow, no clipping).
        //   ! The standard trio is set explicitly on the anchor in BOTH branches: in engines where
        //     `line-clamp`/`continue` are NOT aliases of the -webkit-* pair, a native
        //     `line-clamp: N` + `continue: auto` would otherwise stay authoritative and truncate
        //     mid-word with the rest flowing below (reported 2026-11-18). Engines without the
        //     standard properties ignore these declarations.
        ...(titleMaxLines === 99
            ? [
                  `${TITLE_PREFIX} .ytLockupMetadataViewModelTitle { font-size: ${titleFontSize} !important; line-height: ${titleLineHeight} !important; -webkit-line-clamp: unset !important; line-clamp: unset !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; max-height: none !important; overflow: visible !important; display: block !important; height: auto !important; }`,
              ]
            : [
                  `${TITLE_PREFIX} .ytLockupMetadataViewModelTitle { font-size: ${titleFontSize} !important; line-height: ${titleLineHeight} !important; -webkit-line-clamp: ${titleMaxLines} !important; line-clamp: ${titleMaxLines} !important; block-ellipsis: auto !important; continue: discard !important; text-overflow: clip !important; -webkit-box-orient: vertical !important; display: -webkit-box !important; overflow: hidden !important; max-height: none !important; height: auto !important; }`,
              ]),
        `.ytContentMetadataViewModelMediumText .ytContentMetadataViewModelMetadataText { font-size: ${metaFontSize} !important; line-height: ${metaLineHeight} !important; }`,
        `.ytLockupMetadataViewModelMetadata { padding-top: ${metaPaddingTop} !important; }`,
    ];
    // * forceEqualHeight: give every card in a row the same height. The metadata row keeps its
    //   natural height (title 1-3 lines, meta directly below); spare space remains below the
    //   metadata. Skipped for "99" (all lines — variable heights).
    //   ! Title gets a min-height of (titleLineHeight * titleMaxLines) so all titles reserve the
    //   same vertical space — 1-line titles don't push meta to the bottom (fixes the gap-between-
    //   title-and-meta problem the old flex-grow:1 approach caused).
    //   Chain: ytd-rich-item-renderer (cell) → #content → yt-lockup-view-model →
    //   .ytLockupViewModelHost (flex column: thumbnail + metadata).
    //   ! DESCENDANT, not child combinators (live capture 2026-11-23): the renderer is a
    //     `display:flex; flex-direction:column; align-items:center` container with #contents /
    //     row wrappers between it and the items, so `ytd-rich-grid-renderer > ytd-rich-item-renderer`
    //     never matched — the whole block was dead CSS.
    //   ! The renderer's own `align-items` is NOT touched: native `center` provides the side
    //     gutters; overriding it with `stretch` made every card edge-to-edge.
    //   ! The menu button's vertical placement belongs to styling.menuButton.position (align-self);
    //     do not emit a margin-top rule here, or the "top" position cannot win.
    if (s.forceEqualHeight && titleMaxLines !== 99) {
        rules.push(
            // * Each item fills its row height (block axis of whatever row wrapper YT uses).
            `ytd-rich-grid-renderer ytd-rich-item-renderer { align-self: stretch !important; }`,
            // * Propagate 100% height down the chain so the flex column reaches the cell height.
            `ytd-rich-grid-renderer ytd-rich-item-renderer > #content { height: 100% !important; }`,
            `ytd-rich-grid-renderer ytd-rich-item-renderer .ytLockupViewModelWrapper { height: 100% !important; }`,
            // * The lockup host becomes a flex column: thumbnail (fixed) + metadata (natural).
            `ytd-rich-grid-renderer ytd-rich-item-renderer:not([is-shelf-item]) .ytLockupViewModelHost { display: flex !important; flex-direction: column !important; height: 100% !important; }`,
            // * Title reserves max-lines worth of height — all titles equal-tall, meta starts at
            //   the same Y position regardless of actual title length (1 vs 3 lines).
            `ytd-rich-grid-renderer ytd-rich-item-renderer:not([is-shelf-item]) .ytLockupMetadataViewModelTitle { min-height: calc(${titleLineHeight} * ${titleMaxLines}) !important; }`,
        );
    }
    // * Row layout: a SPLIT row (break-element pass in meta-split.ts) REQUIRES inline flow —
    //   flex would turn the break into a gap-inflated flex item and space-between would pull
    //   multi-channel names apart (Fall 2 analysis 2026-10-24). metaAlign "block" has no
    //   per-line meaning in a split row → documented fallback to start (user decision).
    //   Base rule = the NON-split state (mixed with metaAlign block → flex space-between,
    //   otherwise inline block + text-align). The marker-scoped override below turns
    //   dynamically split mixed rows into inline flow as well.
    const isSplit = s.metaLayout === "split";
    if (!isSplit && metaAlign === "block") {
        rules.push(
            `${ROW_SELECTOR} { display: flex !important; justify-content: space-between !important; align-items: center !important; gap: 8px !important; width: 100% !important; }`,
        );
    } else {
        const align = isSplit && metaAlign === "block" ? "left" : metaAlign;
        rules.push(
            `${ROW_SELECTOR} { display: block !important; width: 100% !important; text-align: ${align} !important; }`,
        );
    }
    // * Channel-name delimiter (collab rows, "A und B") — layout-INDEPENDENT semantic fix:
    //   YT gives EVERY delimiter margin 4px/4px; a multi-channel delimiter is EMPTY (0px
    //   content) → the join renders an ~8px double-space before "und". Neutralize the margins
    //   and inject ONE real space char so the join matches single-channel rows in mixed AND
    //   split (user decision 2026-11-18: only the name↔name delimiter; the stats separator
    //   keeps native spacing — different semantics).
    rules.push(
        `${COLLAB_DELIMITED} { margin: 0 !important; padding: 0 !important; }`,
        `${COLLAB_DELIMITED}:empty::before { content: " " !important; }`,
    );
    // * Split companion rules — marker-scoped and emitted in BOTH modes (mixed splits rows
    //   dynamically, split always). Only rows the pass actually split carry the marker, so
    //   one-line mixed rows keep YT's native stats spacing.
    //   - row override: forces inline flow (overrides the flex base rule for metaAlign
    //     "block") and applies the documented left fallback.
    //   - break box: display:block + height 0 ends line 1 inside the inline flow.
    //   - views gap: constant margin instead of YT's delimiter roulette (" " single-channel,
    //     EMPTY multi-channel — analysis 2026-10-24). Marker-driven (bug #11): only texts the
    //     text pass classified as views get the gap — never channel names.
    //   - delimiter displacement: the delimiter between views and date is hidden (the margin
    //     above carries the separation) — empty delimiters would glue, " " ones would stack.
    //   - blanket delimiter neutralization covers the stats delimiter and the EMPTY delimiter
    //     that ends line 1 (an 8px trailing margin there could shift centered text). The
    //     name↔name join above is the scoped, layout-independent rule.
    const gap = STATS_GAP_MAP[s.metaStatsGap] ?? STATS_GAP_MAP.normal;
    const splitAlign = metaAlign === "block" ? "left" : metaAlign;
    rules.push(
        `${SPLIT_ROW} { display: block !important; width: 100% !important; text-align: ${splitAlign} !important; }`,
        `${SPLIT_ROW} .${ROWBREAK_CLASS} { display: block !important; height: 0 !important; }`,
        `${SPLIT_ROW} [data-yt-tweaks-views] { margin-inline-end: ${gap} !important; }`,
        `${SPLIT_ROW} [data-yt-tweaks-views] + .ytContentMetadataViewModelDelimiter { display: none !important; }`,
        `${SPLIT_ROW} .ytContentMetadataViewModelDelimiter { margin: 0 !important; padding: 0 !important; }`,
        `${SPLIT_ROW} .ytContentMetadataViewModelDelimiter:empty::before { content: " " !important; }`,
    );
    // * Measurement helper (mixed only): the pass adds MEASURE_CLASS while reading the full
    //   single-line content width. nowrap must beat the native pre-wrap spans; max-content
    //   must beat the base width:100%; the break is hidden — a block-level break would make
    //   max-content the MAX of both lines instead of their sum.
    if (!isSplit) {
        rules.push(
            `${MEASURE_ROW} { width: max-content !important; min-width: 0 !important; max-width: none !important; }`,
            `${MEASURE_ROW}, ${MEASURE_ROW} * { white-space: nowrap !important; }`,
            `${MEASURE_ROW} .${ROWBREAK_CLASS} { display: none !important; }`,
        );
    }
    // * Centered alignment (bug #2): `text-align: center` centers inside the TEXT COLUMN, which is
    //   narrowed on the left by the avatar and on the right by the menu button — and YouTube pads
    //   the title anchor on the right
    //   (`.ytLockupMetadataViewModelHasMenuButton .ytLockupMetadataViewModelTitle { padding-right: 24px }`).
    //   The visual axis therefore shifts by half the difference between the two side insets.
    //
    //   ┌──────────────── host ────────────────┐
    //   │ [avatar] [──── text column ────] [⋮] │   column box [L, W − R]
    //   │          L                      R    │   axis = L + (W − R − L) / 2
    //   └──────────────────────────────────────┘
    //
    //   The side widths must NOT be assumed (avatar preset/margin, menu preset/native/overlaid) —
    //   `core/title-inset.ts` measures L and R per item and publishes
    //   --yt-tweaks-inset-left/--yt-tweaks-inset-right on the host; the padding below applies them.
    //   ! The anchor + inner span must be padding-free: a horizontal inset ON the clamp owner is a
    //     known clamp/ellipsis quirk surface (bug #2) — the inset lives on the h3 wrapper instead.
    //   ! Emitted LAST so the row-layout rules above stay the first match for row selectors.
    const centered = titleAlign === "center" || metaAlign === "center";
    if (centered) {
        // * Only the LEFT padding is zeroed here — the right side is owned by
        //   styling.menuButton.reserveSpace (TextContainer padding-right). A full
        //   `padding-inline: 0` would outrank the menu reserve rule and silently kill it.
        rules.push(
            `${TITLE_PREFIX} .ytLockupMetadataViewModelTextContainer { padding-left: 0 !important; }`,
            `${TITLE_PREFIX} .ytLockupMetadataViewModelTitle, ${TITLE_PREFIX} .ytLockupMetadataViewModelTitle .ytAttributedStringHost { padding-inline: 0 !important; margin-inline: 0 !important; }`,
        );
        const inset = `var(${INSET_LEFT_PROP}, 0px) var(${INSET_RIGHT_PROP}, 0px)`;
        if (titleAlign === "center") {
            rules.push(
                `${TITLE_PREFIX} .ytLockupMetadataViewModelHeadingReset { padding-inline: ${inset} !important; margin-inline: 0 !important; box-sizing: border-box !important; }`,
            );
        }
        if (metaAlign === "center") {
            // * box-sizing: the row keeps width:100% — the padding must not overflow the column.
            rules.push(
                `${TITLE_PREFIX} .ytContentMetadataViewModelMetadataRow { padding-inline: ${inset} !important; box-sizing: border-box !important; }`,
            );
        }
    }
    return rules;
}

/**
 * Builds the avatar CSS rules from the styling slice.
 *
 * @param s - The styling settings slice.
 * @returns CSS rule strings.
 */
function avatarCss(s: StylingSettings): string[] {
    if (!s.avatar.enabled && !s.avatar.hide) return [];
    const rules: string[] = [];
    if (s.avatar.hide) {
        rules.push(`.ytLockupMetadataViewModelAvatar { display: none !important; }`);
    }
    if (s.avatar.enabled) {
        const px = AVATAR_SIZE_MAP[s.avatar.size];
        if (px) {
            rules.push(
                `.ytSpecAvatarShapeAvatarSizeMedium, .ytSpecAvatarShapeAvatarSizeSmall, .ytSpecAvatarShapeAvatarSizeLarge { width: ${px} !important; height: ${px} !important; min-width: ${px} !important; }`,
                `.ytSpecAvatarShapeAvatarSizeMedium img, .ytSpecAvatarShapeAvatarSizeSmall img, .ytSpecAvatarShapeAvatarSizeLarge img { width: ${px} !important; height: ${px} !important; }`,
                `.ytLockupMetadataViewModelAvatar { margin-right: ${s.avatar.margin}rem !important; }`,
            );
        }
    }
    return rules;
}

/**
 * Builds the menu-button CSS rules from the styling slice.
 *
 * * Axes: visibility (visible | hidden | hover), size (default = no rule, presets scale the
 *   button/icon), arrangement (horizontal = icon rotate 90°), position (top/bottom via absolute
 *   offsets) and reserve (TextContainer padding that keeps the button footprint free).
 * ! YouTube positions the wrapper ABSOLUTELY (`.ytLockupMetadataViewModelMenuButton`:
 *   `position:absolute; top:-6px; right:-10px`), so `align-self` is inert and a hidden wrapper
 *   reserves no space. The host is forced `position:relative`; the wrapper is overridden with
 *   `!important` + a host-qualified selector so the native `MoveLockupOverflowMenuToBottomRight`
 *   variant cannot win. Space reservation is text padding (TextContainer) with the native
 *   `HasMenuButton → Title padding-right:24px` zeroed to avoid a double reserve.
 * * Visibility uses opacity + pointer-events (never `visibility`) so the button stays focusable;
 *   `visible` overrides the native `ShowMenuButtonOnHover` class, `hidden` uses `display:none`.
 * * Sizing targets ONLY the <button> (native size M ≈ 36×36px with 24px icon). The wrapper
 *   margin is never overridden (YT positions the button flush to the metadata row's right edge) —
 *   overriding it made the button jump into the corner. The icon scales proportionally (native
 *   ratio: button = 1.5 × icon).
 * ! padding must be zeroed: the native MainstagePadding is fixed (not relative), so a resized
 *   button with leftover padding renders the hover circle oval/stadium-shaped. border-radius:50%
 *   keeps the hover/feedback layer a perfect circle at every preset size.
 * * DOM-Fixture: __fixtures__/home-grid-item.fixture.html — button.ytSpecButtonShapeNextIconButton
 *   inside .ytLockupMetadataViewModelMenuButton > button-view-model; feedback = yt-touch-feedback-shape.
 *
 * @param s - The styling settings slice.
 * @returns CSS rule strings.
 */
function menuButtonCss(s: StylingSettings): string[] {
    if (!s.menuButton.enabled) return [];

    const visibility =
        s.menuButton.visibility === "hidden" || s.menuButton.visibility === "hover"
            ? s.menuButton.visibility
            : "visible";
    const arrangement = s.menuButton.arrangement === "horizontal" ? "horizontal" : "vertical";
    const position = s.menuButton.position === "bottom" ? "bottom" : "top";
    const reserve = s.menuButton.reserveSpace === true;
    const px = s.menuButton.size === "default" ? undefined : MENU_BUTTON_SIZE_MAP[s.menuButton.size];
    // * Reserve math uses the click size; `default` means the native 36px preset base.
    const buttonPx = px === undefined ? 36 : Number.parseInt(px, 10);

    const rules: string[] = [
        `${MENU_HOST} { position: relative !important; }`,
        `${MENU_HOST} ${MENU_WRAPPER} { position: absolute !important; left: auto !important; transform: none !important; ${
            position === "bottom"
                ? "top: auto !important; bottom: 0 !important; right: 0 !important;"
                : "top: -6px !important; bottom: auto !important; right: -10px !important;"
        } }`,
    ];

    if (visibility === "visible") {
        // * Native `ShowMenuButtonOnHover` keeps opacity 0 until YouTube flips `Visible`.
        rules.push(`${MENU_HOST} ${MENU_WRAPPER} { opacity: 1 !important; pointer-events: auto !important; }`);
    } else if (visibility === "hidden") {
        rules.push(`${MENU_HOST} ${MENU_WRAPPER} { display: none !important; }`);
    } else {
        // * Opacity (not display/visibility) keeps the button focusable and revealable.
        rules.push(
            `${MENU_HOST} ${MENU_WRAPPER} { opacity: 0 !important; pointer-events: none !important; transition: opacity .2s !important; }`,
            `${MENU_REVEAL}, ${MENU_WRAPPER}:focus-within { opacity: 1 !important; pointer-events: auto !important; }`,
        );
    }

    if (reserve) {
        // * Reserve is independent of visibility: the text keeps the button footprint free.
        // * Top: button click size minus the native −10px right overflow + 2px gap (36 → 28px).
        // * Bottom: full click size + 2px gap (36 → 38px).
        const reservePx = position === "bottom" ? buttonPx + 2 : Math.max(0, buttonPx - 8);
        rules.push(
            `${MENU_HOST} .ytLockupMetadataViewModelTextContainer { padding-right: ${reservePx}px !important; }`,
            // * Defeat the native HasMenuButton title padding — otherwise the reserve doubles.
            `${MENU_HOST} .ytLockupMetadataViewModelTitle { padding-right: 0 !important; }`,
        );
    }

    if (px) {
        // * Native ratio: button (36px) = 1.5 × icon (24px) — keep the icon proportionally smaller.
        const iconPx = `calc(${px} / 1.5)`;
        rules.push(
            `${MENU_BUTTON} { width: ${px} !important; height: ${px} !important; min-width: 0 !important; min-height: 0 !important; padding: 0 !important; border-radius: 50% !important; position: relative !important; }`,
            `${MENU_ICON} { width: ${iconPx} !important; height: ${iconPx} !important; }`,
            `${MENU_ICON} .ytIconWrapperHost { width: ${iconPx} !important; height: ${iconPx} !important; }`,
            `${MENU_BUTTON} yt-touch-feedback-shape { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; margin: 0 !important; border-radius: 50% !important; }`,
            `${MENU_BUTTON} yt-touch-feedback-shape .ytSpecTouchFeedbackShapeHoverEffect { border-radius: 50% !important; }`,
            `${MENU_BUTTON} yt-touch-feedback-shape .ytSpecTouchFeedbackShapeStroke { border-radius: 50% !important; }`,
            `${MENU_BUTTON} yt-touch-feedback-shape .ytSpecTouchFeedbackShapeFill { border-radius: 50% !important; }`,
        );
    }

    if (arrangement === "horizontal") {
        rules.push(`${MENU_ICON} { transform: rotate(90deg) !important; }`);
    }

    if (visibility === "hover") {
        // * Touch/no-hover devices cannot reveal, so keep the menu reachable. Emitted last so it
        //   wins over the resting opacity:0 rule.
        rules.push(
            `@media (hover: none) { ${MENU_HOST} ${MENU_WRAPPER} { opacity: 1 !important; pointer-events: auto !important; } }`,
        );
    }

    return rules;
}

/**
 * Aggregates all grid-styling CSS (title/meta + avatar + menu-button) from the styling slice.
 *
 * ! Two zones share this feature: `styling.enabled` gates title/meta typography only
 *   (`titleMetaCss`), while `zones.metaRow` gates the avatar and menu-button rules. A
 *   registry `areaKey` is therefore not possible (design-contracts.md).
 *
 * @param slice     - The styling settings slice (StylingSettings).
 * @param metaRowOn - False disables the metadata-row zone (avatar + 3-dot rules).
 * @returns CSS rule strings.
 */
function gridStylingCss(slice: unknown, metaRowOn = true): string[] {
    const s = slice as StylingSettings;
    const rowRules = metaRowOn ? [...avatarCss(s), ...menuButtonCss(s)] : [];
    return [...titleMetaCss(s), ...rowRules];
}

/**
 * Marks every element between the text container and the title anchor as clamp-release.
 *
 * * Only the marked ancestors are matched by CSS afterwards, so no `:has()` subtree
 *   invalidation is needed when YouTube flips hover classes on a card.
 *
 * @param incremental - True for registry/observer passes (gate applies).
 */
export function markClampRelease(incremental: boolean | undefined): void {
    if (!clampReleaseGate.shouldRun(incremental)) return;
    document.querySelectorAll(`[${CLAMP_RELEASE_ATTR}]`).forEach((el) => el.removeAttribute(CLAMP_RELEASE_ATTR));
    for (const title of document.querySelectorAll<HTMLElement>(`${TITLE_PREFIX} .ytLockupMetadataViewModelTitle`)) {
        const container = title.closest<HTMLElement>(CLAMP_CONTAINER_SELECTOR);
        if (!container) continue;
        let node = title.parentElement;
        while (node !== null && node !== container) {
            node.setAttribute(CLAMP_RELEASE_ATTR, "1");
            node = node.parentElement;
        }
    }
}

/** Removes every clamp-release marker (kill-switch / live-apply restore). */
function clearClampRelease(): void {
    clampReleaseGate.reset();
    document.querySelectorAll(`[${CLAMP_RELEASE_ATTR}]`).forEach((el) => el.removeAttribute(CLAMP_RELEASE_ATTR));
}

/**
 * Runs the measured title-inset pass plus the clamp-release marker pass for the page.
 *
 * @param ctx - The page context.
 */
function gridStylingRun(ctx: PageCtx): void {
    markClampRelease(true);
    runTitleInset(ctx.settings, { incremental: true });
}

/** Undoes both DOM effects owned by this feature (measured insets + meta split breaks). */
function gridStylingRestore(): void {
    clearClampRelease();
    restoreTitleInset();
    restoreMetaSplit();
}

/**
 * Menu-button CSS only (no typography/avatar/DOM passes) for non-grid lockup surfaces.
 *
 * @param slice - The styling settings slice.
 * @param ctx   - Page context; `zones.metaRow` gates the menu-card settings.
 * @returns CSS rule strings.
 */
function menuOnlyCss(slice: unknown, ctx?: PageCtx): string[] {
    const s = slice as StylingSettings;
    return (ctx?.settings?.zones?.metaRow ?? true) ? menuButtonCss(s) : [];
}

/**
 * Grid-styling feature: title/meta/avatar/menuButton CSS + the measured title inset for grid pages.
 * Off-grid (watch/search/history) it emits the menu-button CSS only, so the 3-dot settings work
 * on recommendations and search/history lockups without touching their typography/layout.
 *
 * * DOM-Fixture: __fixtures__/home-grid-item.fixture.html (re-captured 2026-11-17, locale=de)
 *   Selectors .ytLockupMetadataViewModelStandard / .ytContentMetadataViewModelMetadataText →
 *   light DOM. Shadow-DOM-Grenze: ytd-rich-item-renderer internals (not needed for CSS).
 * ~ DECISION-LOG: title text-align applied to h3+a+span (YT may render span as block). The
 *   anchor owns the SINGLE clamp chain and its height (display:-webkit-box + -webkit-line-clamp for
 *   N lines, block for "99"; `max-height: none` so a competing height authority cannot put the
 *   ellipsis on an earlier line — bug #2). The anchor is the only padding-free element of the chain:
 *   native clamps above (h3 HeadingReset) and below (attributed-string span) are released, and the
 *   centered inset lives on the h3 wrapper. TextContainer width:100% required so text-align centers
 *   within full container width, not intrinsic content width.
 * * Centered alignment: side widths (avatar, menu button column, YouTube's native title
 *   padding-right) are MEASURED per item by core/title-inset.ts and published as
 *   --yt-tweaks-inset-left/--yt-tweaks-inset-right on the host — CSS pads with those variables, so
 *   the axis is exact with a visible/hidden avatar and a visible/hidden/repositioned menu button
 *   (design-contracts.md supersedes the earlier preset-based symmetric reserve).
 * * Meta-line companion CSS lives here (styling slice owner), marker-scoped and used by BOTH
 *   modes: "mixed" splits measured overflowing rows, "split" always. The break-element DOM
 *   pass + measurement live in the meta-split feature (core/meta-split.ts) — registered AFTER
 *   text-shorten so its marker-fallback anchor is set within the same registry pass. This
 *   feature owns the shared restore (styling.enabled toggle removes breaks, markers and the
 *   measured insets).
 */
export const gridStylingFeature: Feature = {
    id: "grid-styling",
    settingsPath: "styling",
    pages: {
        home: {
            css: (slice, ctx) => gridStylingCss(slice, ctx?.settings?.zones?.metaRow ?? true),
            run: gridStylingRun,
            restore: gridStylingRestore,
        },
        subscriptions: {
            css: (slice, ctx) => gridStylingCss(slice, ctx?.settings?.zones?.metaRow ?? true),
            run: gridStylingRun,
            restore: gridStylingRestore,
        },
        channel: {
            css: (slice, ctx) => gridStylingCss(slice, ctx?.settings?.zones?.metaRow ?? true),
            run: gridStylingRun,
            restore: gridStylingRestore,
        },
        watch: { css: menuOnlyCss },
        search: { css: menuOnlyCss },
        history: { css: menuOnlyCss },
    },
    liveApplyKeys: [
        "styling.enabled",
        "zones.metaRow",
        "styling.titleSize",
        "styling.metaSize",
        "styling.metaSpacing",
        "styling.titleMaxLines",
        "styling.titleAlign",
        "styling.metaAlign",
        "styling.metaLayout",
        "styling.metaStatsGap",
        "styling.avatar.enabled",
        "styling.avatar.hide",
        "styling.avatar.size",
        "styling.avatar.margin",
        "styling.menuButton.enabled",
        "styling.menuButton.visibility",
        "styling.menuButton.size",
        "styling.menuButton.arrangement",
        "styling.menuButton.position",
        "styling.menuButton.reserveSpace",
        "styling.forceEqualHeight",
    ],
    validate: validateStyling,
};

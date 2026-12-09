import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { HistoryChipsSettings, Settings } from "../settings";
import { chipPresetTextColor, resolveChipColor } from "./chip-colors";
import { chipColorCss } from "./chip-layout";
import { resolveChipSlice, validateChipSlice } from "./chip-settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: history-chips feature — history-page filter-chip color override (pure CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * Pure CSS: overrides the background color of active (selected) and inactive (non-selected)
//   filter chips on the history page ("Alle / Videos / Shorts / Podcasts"), plus optional chip
//   size and layout. No DOM mutation, no JS handlers — only CSS rules emitted via the registry.
//   Applies only to `ctx.page === "history"`.
//
// * DOM (fixture `history-chips`, captured 2026-11-28): the history filter bar is the view-model
//   chip bar — NOT the home `ytd-feed-filter-chip-bar-renderer` / chip-cloud renderers:
//
//   chip-bar-view-model                                   (flex row, h 32)
//     └─ div[role=tablist].ytChipBarViewModelChipBarScrollContainer  (flex, overflow auto hidden)
//          └─ div.ytChipBarViewModelChipWrapper           (block, margin-right 8)
//               └─ chip-view-model                        (block)
//                    └─ chip-shape
//                         └─ button[role=tab][aria-selected]
//                              └─ .ytChipShapeChip.ytChipShapeActive|Inactive
//
//   Consequences: the chip element is `chip-view-model` (not `yt-chip-cloud-chip-renderer`), the
//   surface class is still `.ytChipShapeChip`, and there are no `#chips` / `#scroll-container` /
//   arrow ids. Color + size rules are scoped to `chip-bar-view-model` (component scope, like
//   watch) so chip bars in history item sections are never touched.
//
// ! Do not widen the selectors back to page-wide: the previous page-wide guess matched nothing
//   on the live page (reported 2026-11-28), which silently disabled all four options.

/** History filter-chip bar host (fixture-verified 2026-11-28). */
const HISTORY_BAR = "chip-bar-view-model";

/** View-model chip element on the history bar (fixture-verified 2026-11-28). */
const HISTORY_CHIP = "chip-view-model";

/** Visible chip surface inside the chip element (same class as home/watch). */
const HISTORY_SURFACE = ".ytChipShapeChip";

/** Horizontal scroll container that doubles as the wrapping chip list (fixture-verified). */
const HISTORY_ROW = ".ytChipBarViewModelChipBarScrollContainer";

/**
 * Builds the history-page filter-chip CSS: active + inactive background overrides, optional
 * chip size and the layout modes `collapse` (native) / `stack` (wrapping list) / `hide`.
 *
 * @param slice - The history-chips settings slice (ignored in uniform mode).
 * @param ctx   - The current page context (carries the full settings for scope resolution).
 * @returns CSS rule strings (empty when disabled).
 */
function historyChipsCss(slice: unknown, ctx: PageCtx): string[] {
    const c = resolveChipSlice(slice as HistoryChipsSettings, ctx.settings).slice;
    if (!c.enabled) return [];
    const rules = chipColorCss({
        scope: HISTORY_BAR,
        chip: HISTORY_CHIP,
        surface: HISTORY_SURFACE,
        active: resolveChipColor(c.activeColor, c.activeColorHex, "active"),
        activeText: chipPresetTextColor(c.activeColor, "active"),
        inactive: resolveChipColor(c.inactiveColor, c.inactiveColorHex, "inactive"),
        inactiveText: chipPresetTextColor(c.inactiveColor, "inactive"),
        size: c.chipSize,
        sizePx: c.chipSizeCustom,
    });
    if (c.layout === "stack") {
        // * The scroll container is the chip list: make it wrap in place instead of scrolling.
        //   `height:auto` grows the bar; the wrappers keep their native margin-right:8, so only a
        //   row gap is added (native vertical spacing is 0).
        const justify =
            c.align === "center"
                ? " justify-content:center !important;"
                : c.align === "right"
                  ? " justify-content:flex-end !important;"
                  : "";
        rules.push(
            `${HISTORY_BAR} { height:auto !important; }`,
            `${HISTORY_BAR} ${HISTORY_ROW} { flex-wrap:wrap !important; overflow:visible !important;` +
                ` width:100% !important; max-width:100% !important; height:auto !important;` +
                ` white-space:normal !important; row-gap:4px !important;${justify} }`,
        );
    } else if (c.layout === "hide") {
        // * The bar's ancestors (`#header`, `#header-container`) are content-sized blocks with no
        //   padding/margin (fixture-computed 2026-11-28), so hiding the bar collapses them.
        rules.push(`${HISTORY_BAR} { display:none !important; }`);
    }
    return rules;
}

/**
 * Validates the history-chips slice: custom-hex fields must match the hex regex when their mode
 * is "custom" (also when the shared uniform slice is in effect).
 *
 * @param slice    - The history-chips settings slice.
 * @param settings - The full settings (scope-mode resolution).
 * @returns Validation errors (empty when all valid).
 */
function validateHistoryChips(slice: unknown, settings?: Settings): ValidationError[] {
    const resolved = resolveChipSlice(slice as HistoryChipsSettings, settings);
    return validateChipSlice(resolved.slice, resolved.prefix || "historyChips");
}

/**
 * History-chips feature: history-page filter-chip active + inactive color override, chip size,
 * and layout modes `collapse` (native) / `stack` (wrapping list) / `hide` (pure CSS).
 *
 * * DOM-Fixture: `history-chips` scene (dev catalog, captured 2026-11-28; history requires a
 *   logged-in session). Pure CSS, no DOM mutation → no run/restore behaviors. The fixture test
 *   pins the captured bar → scroll-container → chip → surface chain.
 * note DECISION-LOG: mirrors feed-chips/channel-chips (shared `chipColorCss` builder) but scoped to
 *   the history page. Independent settings (own toggle + own colors) so all four surfaces can be
 *   styled separately; `chipSettings.mode === "uniform"` routes all four features through one
 *   shared slice instead. `hide` only removes the filter-chip bar.
 */
export const historyChipsFeature: Feature = {
    id: "history-chips",
    settingsPath: "historyChips",
    pages: {
        history: { css: historyChipsCss },
    },
    liveApplyKeys: [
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
    ],
    validate: validateHistoryChips,
};

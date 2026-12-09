import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { Settings, WatchChipsSettings } from "../settings";
import { chipPresetTextColor, resolveChipColor } from "./chip-colors";
import { chipColorCss, stackLayoutCss } from "./chip-layout";
import { resolveChipSlice, validateChipSlice } from "./chip-settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: watch-chips feature — watch-page related-chip-bar color override (pure CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * Pure CSS: overrides the background color of active (selected) and inactive (non-selected)
//   chips in the watch page's related-video sidebar chip bar. No DOM mutation, no JS handlers —
//   only CSS rules emitted via the registry. Applies only to the watch page.
//
// * DOM (verified via user-provided HTML 2026-08-28): the watch-page related chip bar is
//   `yt-related-chip-cloud-renderer` wrapping the same `yt-chip-cloud-chip-renderer` chips as the
//   homepage, with the same inner `.ytChipShapeChip ytChipShapeActive`/`ytChipShapeInactive`
//   surface. The CSS model is identical to feed-chips — only the page scope differs (watch vs home)
//   and the scoping is tightened to `yt-related-chip-cloud-renderer` to avoid touching any
//   homepage chip bar that might coexist transiently during SPA transitions.

/**
 * Builds the watch-page related-chip-bar CSS: active + inactive chip background overrides +
 * optional chip size + stack-layout (wrapping chip list instead of carousel) with alignment.
 *
 * @param slice - The watch-chips settings slice.
 * @returns CSS rule strings (empty when disabled).
 */
function watchChipsCss(slice: unknown, ctx: PageCtx): string[] {
    const c = resolveChipSlice(slice as WatchChipsSettings, ctx.settings).slice;
    if (!c.enabled) return [];
    // * Scope to the related-chip-cloud renderer so homepage chips (if any coexist during SPA
    //   transition) are never affected. The shared builder emits active → inactive → size.
    const SCOPE = "yt-related-chip-cloud-renderer";
    const rules = chipColorCss({
        scope: SCOPE,
        active: resolveChipColor(c.activeColor, c.activeColorHex, "active"),
        activeText: chipPresetTextColor(c.activeColor, "active"),
        inactive: resolveChipColor(c.inactiveColor, c.inactiveColorHex, "inactive"),
        inactiveText: chipPresetTextColor(c.inactiveColor, "inactive"),
        size: c.chipSize,
        sizePx: c.chipSizeCustom,
    });
    if (c.layout === "stack") {
        rules.push(
            ...stackLayoutCss({
                bar: "yt-related-chip-cloud-renderer yt-chip-cloud-renderer",
                row: "#container",
                align: c.align,
            }),
        );
    } else if (c.layout === "hide") {
        // * Hide the watch-page related chip bar entirely (pure CSS display:none — the related-chip
        //   renderer is a normal block, so hiding it leaves a clean gap, no overlap).
        rules.push(`${SCOPE} { display:none !important; }`);
    }
    return rules;
}

/**
 * Validates the watch-chips slice: custom-hex fields must match the hex regex when their mode
 * is "custom" (also when the shared uniform slice is in effect).
 *
 * @param slice    - The watch-chips settings slice.
 * @param settings - The full settings (scope-mode resolution).
 * @returns Validation errors (empty when all valid).
 */
function validateWatchChips(slice: unknown, settings?: Settings): ValidationError[] {
    const resolved = resolveChipSlice(slice as WatchChipsSettings, settings);
    return validateChipSlice(resolved.slice, resolved.prefix || "watchChips");
}

/**
 * Watch-chips feature: watch-page related-chip-bar active + inactive color override (pure CSS).
 *
 * * DOM-Fixture: none captured — CSS selectors manually verified via user-provided HTML +
 *   live-DOM computed-style dump (2026-08-28). Pure CSS, no DOM mutation → no run/restore
 *   behaviors. Scoped to `yt-related-chip-cloud-renderer` to avoid touching the homepage chip bar.
 * ~ DECISION-LOG: mirrors feed-chips (reiner CSS-Farb-Override) but scoped to the watch page's
 *   related-chip-cloud renderer. Independent settings from feed-chips (own toggle + own colors)
 *   so home + watch chips can be styled separately. Layout mode `stack` overrides YT's carousel
 *   (`flex-direction:column` + `overflow:visible` + `transform:none` + arrows `display:none`);
 *   `align` sets `justify-content` per wrapped line (only in `stack`).
 */
export const watchChipsFeature: Feature = {
    id: "watch-chips",
    settingsPath: "watchChips",
    pages: {
        watch: { css: watchChipsCss },
    },
    liveApplyKeys: [
        "watchChips.enabled",
        "watchChips.activeColor",
        "watchChips.activeColorHex",
        "watchChips.inactiveColor",
        "watchChips.inactiveColorHex",
        "watchChips.layout",
        "watchChips.chipSize",
        "watchChips.chipSizeCustom",
        "watchChips.align",
        "chipSettings.mode",
        "chipSettings.uniform",
    ],
    validate: validateWatchChips,
};

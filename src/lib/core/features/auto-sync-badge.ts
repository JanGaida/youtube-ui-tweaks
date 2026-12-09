import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import type { AutoSyncBadgeSettings } from "../settings";
import { processAutoSyncBadge, restoreAutoSyncBadge } from "../badge";
import { DURATION_CHIP_ICON_SIZE_EM } from "../duration-chip";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: auto-sync-badge feature — DOM move + CSS for the auto-sync badge
// ─────────────────────────────────────────────────────────────────────────────
// * hidden mode: inline display:none !important at element level (badge.ts) — beats stylesheet
//   collisions. NO CSS rule here for hidden (stylesheet can't beat !important stylesheet).
// * integrated mode: DOM move (clone the native icon into the thumbnail duration chip) + CSS
//   for the icon slot (white fill, fixed 1em relative to the duration text — design-contracts.md).
//
// * Layout verified against live YouTube (2026-11-18, channel grid): the overlay host is
//   `display:flex; justify-content:flex-end`, the chip is natively `display:flex` with
//   `align-items:center`. An in-flow icon therefore grows the pill to the LEFT while the
//   duration text keeps its exact x/y. Do NOT override the chip's `display` and do NOT add
//   extra `gap`: the native `.ytBadgeShapeIcon` already carries `margin-right:4px`.

/**
 * Builds the integrated-badge CSS rules (duration-chip icon slot + white icon fill).
 *
 * @param slice - The autoSyncBadge settings slice.
 * @returns CSS rule strings.
 */
function badgeCss(slice: unknown): string[] {
    const ab = slice as AutoSyncBadgeSettings;
    if (ab.mode !== "integrated") return [];
    const size = `${DURATION_CHIP_ICON_SIZE_EM}em`;
    return [
        `yt-thumbnail-bottom-overlay-view-model badge-shape:has(> .yt-tweaks-badge-clone) { gap: 4px !important; }`,
        `.yt-tweaks-badge-clone { margin: 0 !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; flex-shrink: 0 !important; width: ${size} !important; height: ${size} !important; color: #fff !important; }`,
        `.yt-tweaks-badge-clone div { width: ${size} !important; height: ${size} !important; }`,
        `.yt-tweaks-badge-clone svg { fill: #fff !important; }`,
    ];
}

/**
 * Runs the badge DOM-move pass (delegates to badge.ts).
 *
 * @param ctx - The page context.
 */
function badgeRun(ctx: PageCtx): void {
    processAutoSyncBadge(ctx.settings);
}

/**
 * Auto-sync-badge feature: DOM move + CSS for the "Auto-synced" badge in grid items.
 *
 * * DOM-Fixture: none captured — the duration-chip DOM is user-verified (2026-11-16):
 *   yt-thumbnail-bottom-overlay-view-model > badge-shape > .ytBadgeShapeText.
 * ~ DECISION-LOG: integrated clones the original .ytBadgeShapeIcon 1:1 into the duration
 *   chip's icon slot (inherits the chip's fill/color, CSS forces white). hidden uses inline
 *   !important because stylesheet !important collides with YT's block + metaAlign block
 *   (same specificity). Neither mode touches the views/date row.
 */
export const autoSyncBadgeFeature: Feature = {
    id: "auto-sync-badge",
    settingsPath: "autoSyncBadge",
    areaKey: "zones.badges",
    pages: {
        home: { css: badgeCss, run: badgeRun, restore: restoreAutoSyncBadge },
        subscriptions: { css: badgeCss, run: badgeRun, restore: restoreAutoSyncBadge },
        channel: { css: badgeCss, run: badgeRun, restore: restoreAutoSyncBadge },
        // * search results + watch recommendations reuse the same lockup structure — the badge
        //   pass is document-wide and must not stay native-only there (KON-2).
        search: { css: badgeCss, run: badgeRun, restore: restoreAutoSyncBadge },
        watch: { css: badgeCss, run: badgeRun, restore: restoreAutoSyncBadge },
    },
    liveApplyKeys: ["autoSyncBadge.mode"],
};

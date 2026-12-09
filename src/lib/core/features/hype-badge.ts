import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import { hypeBadgeCss, processHypeBadge, restoreHypeBadge } from "../hype-badge";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: hype-badge feature — DOM move + CSS for the hype-ranking badge
// ─────────────────────────────────────────────────────────────────────────────
// * hidden mode: inline display:none !important at element level (hype-badge.ts) — beats
//   stylesheet collisions. NO CSS rule here for hidden (stylesheet can't beat !important
//   stylesheet).
// * integrated mode: DOM move (clone the native icon into the thumbnail duration chip) +
//   CSS for the icon slot (white fill, fixed 1em relative to the duration text — design-contracts.md).
//
// * Layout contract (same as the auto-sync badge): the overlay host is
//   `display:flex; justify-content:flex-end`, the chip is natively `display:flex` with
//   `align-items:center`. An in-flow icon therefore grows the pill to the LEFT while the
//   duration text keeps its exact x/y. Do NOT override the chip's `display`.
// ! Deliberate duplicate of features/auto-sync-badge.ts + core/badge.ts (different glyph,
//   same mechanics). Keep them in sync — design-contracts.md records the factory follow-up.

/**
 * Runs the hype-badge DOM pass (delegates to hype-badge.ts).
 *
 * @param ctx - The page context.
 */
function hypeBadgeRun(ctx: PageCtx): void {
    processHypeBadge(ctx.settings);
}

/**
 * Hype-ranking-badge feature: DOM move + CSS for the "Platz N im Hype-Ranking" badge.
 *
 * * DOM captures: `channel-grid-item.fixture.html` + `member-only-badge.fixture.html`
 *   (12px star glyph, `Platz 71 im Hype-Ranking`) and the live DOM 2026-11-18 (24px
 *   sparkle glyph, `Platz 12 im Hype-Ranking`). The duration-chip DOM is shared with
 *   `core/duration-chip.ts`.
 * ~ DECISION-LOG: integrated clones the original .ytBadgeShapeIcon 1:1 into the duration
 *   chip's icon slot (inherits the chip's fill/color, CSS forces white). hidden uses inline
 *   !important because stylesheet !important collides with YT's block + metaAlign block
 *   (same specificity). Neither mode touches the views/date row. Default mode is
 *   `standard` — the badge carries the rank as text, so hiding it must be an explicit choice.
 */
export const hypeBadgeFeature: Feature = {
    id: "hype-badge",
    settingsPath: "hypeBadge",
    areaKey: "zones.badges",
    pages: {
        home: { css: hypeBadgeCss, run: hypeBadgeRun, restore: restoreHypeBadge },
        subscriptions: { css: hypeBadgeCss, run: hypeBadgeRun, restore: restoreHypeBadge },
        channel: { css: hypeBadgeCss, run: hypeBadgeRun, restore: restoreHypeBadge },
        // * search results + watch recommendations reuse the same lockup structure (KON-2).
        search: { css: hypeBadgeCss, run: hypeBadgeRun, restore: restoreHypeBadge },
        watch: { css: hypeBadgeCss, run: hypeBadgeRun, restore: restoreHypeBadge },
    },
    liveApplyKeys: ["hypeBadge.mode"],
};

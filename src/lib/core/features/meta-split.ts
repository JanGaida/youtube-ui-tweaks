import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import { runMetaSplit, restoreMetaSplit } from "../meta-split";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: meta-split feature — adaptive / always split metadata line
// ─────────────────────────────────────────────────────────────────────────────
// * Dedicated views+date line in grid-item metadata rows (analysis 2026-10-24, adaptive
//   mode 2026-11-18): "mixed" measures the row and splits ONLY when the full content does
//   not fit on one line; "split" always uses two lines. DOM pass in core/meta-split.ts,
//   companion CSS (marker-scoped break box, views gap, delimiter displacement) in
//   grid-styling.ts.
//
// * Registered AFTER text-shorten (features/index.ts): the pass anchors primarily on
//   the structural leading icon (order-independent), but its fallback anchor is the
//   views marker [data-yt-tweaks-views] — set by the text pass. Running in a separate
//   feature AFTER text-shorten means the marker already exists within the SAME
//   registry pass (boot runs runAll() once, then starts the observer — a first-pass
//   marker dependency on a LATER pass would never resolve on static fixtures and
//   would flash unsplit rows in live grids).
//
// * Shares the "styling" settings slice with grid-styling (two features may own the
//   same slice): CSS + validation stay with grid-styling, this feature only owns the
//   DOM pass + its live-apply keys.

/**
 * Runs the meta-split DOM pass for the page.
 *
 * * `incremental` gates the measured pass on the layout version — the observer pass fires on
 *   every content mutation, the measurement must not.
 *
 * @param ctx - The page context.
 */
function splitRun(ctx: PageCtx): void {
    runMetaSplit(ctx.settings, { incremental: true });
}

/** Meta-split feature: adaptive/always views+date line (break-element DOM pass). */
export const metaSplitFeature: Feature = {
    id: "meta-split",
    settingsPath: "styling",
    pages: {
        home: { run: splitRun, restore: restoreMetaSplit },
        subscriptions: { run: splitRun, restore: restoreMetaSplit },
        channel: { run: splitRun, restore: restoreMetaSplit },
    },
    liveApplyKeys: ["styling.metaLayout", "styling.metaStatsGap"],
};

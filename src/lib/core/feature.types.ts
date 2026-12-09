import type { PageCtx, PageType } from "./page";
import type { Settings } from "./settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Feature contracts — registry-driven tweak architecture
// ─────────────────────────────────────────────────────────────────────────────
// * Each Feature declares per-page behaviors (css/run/restore) keyed by PageType. The registry
//   dispatches to the matching behavior for the current page (or "*" fallback). This replaces
//   the hardcoded runOnce body, the live-apply key switch, and the monolithic generateCSS.

/** Per-page behavior of a feature: CSS rules, DOM pass, and optional restore. */
export interface PageBehavior {
    /** Generates CSS rules for this page from the feature's settings slice. */
    css?: (slice: unknown, ctx: PageCtx) => string[];
    /** Runs a DOM mutation pass for this page (e.g. text-shorten, ads-hide). */
    run?: (ctx: PageCtx) => void;
    /** Undoes prior DOM mutations (called before a re-run on settings change). */
    restore?: () => void;
}

/** A validation error tied to a settings dot-path. */
export interface ValidationError {
    /** The settings dot-path that failed validation. */
    path: string;
    /** Human-readable error message. */
    message: string;
}

/** A self-registering tweak feature. */
export interface Feature {
    /** Unique feature id (e.g. "title-align"). */
    id: string;
    /**
     * Root settings dot-path this feature owns (e.g. "styling.titleAlign").
     *
     * * Absent for behavior-only features that own no settings slice (e.g. `streamed`,
     *   which is gated solely by its zone). Such features receive `undefined` as the css
     *   slice argument and must ignore it.
     */
    settingsPath?: string;
    /** Per-page behaviors; the registry picks `pages[ctx.page]` or `pages["*"]` as fallback. */
    pages: Partial<Record<PageType, PageBehavior>>;
    /** Settings dot-paths that trigger restore+re-run on live-apply (replaces the hardcoded switch). */
    liveApplyKeys: string[];
    /**
     * Optional zone gate (e.g. `zones.thumbnail`) this feature belongs to.
     *
     * * The registry skips the feature's CSS and DOM pass while the path resolves to `false`,
     *   so one panel switch can restore the YouTube-native state of a whole card zone
     *   (design-contracts.md). Only declare this on features that serve exactly ONE zone — features that
     *   feed two zones (`text-shorten`, `grid-styling`) gate the zone inside their own code.
     */
    areaKey?: string;
    /**
     * Optional validator for this feature's settings slice.
     *
     * * `settings` is the full settings tree — features whose slice resolution depends on
     *   another setting (e.g. the chip scope mode) validate the slice that is actually in
     *   effect instead of the dormant one.
     */
    validate?: (slice: unknown, settings?: Settings) => ValidationError[];
}

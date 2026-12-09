import type { Settings } from "./settings";
import { getPageCtx, type PageCtx } from "./page";
import log, { isDebugEnabled, SCOPES } from "./log";
import { createMeasureGate } from "./layout-version";
import { INSET_LEFT_PROP, INSET_RIGHT_PROP } from "./title-inset";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: meta-split — adaptive single-line / always-split metadata line
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube renders channel names + views + date in ONE inline metadata row. With a long
//   channel name the row either wraps raggedly (views/date split unpredictably) or clips the
//   date out of the card. Two modes share this pass:
//
//   ┌ mixed (default) ────────────────────────────────────────────────────────┐
//   │ measure the row's single-line content width; insert the break ONLY when │
//   │ it exceeds the available content box → one line while it fits, two      │
//   │ lines when it does not.                                                 │
//   └─────────────────────────────────────────────────────────────────────────┘
//   ┌ split ──────────────────────────────────────────────────────────────────┐
//   │ always insert the break: names in line 1, views+date in line 2.         │
//   └─────────────────────────────────────────────────────────────────────────┘
//
// * Anchor (bug #11 rationale — structural selectors lie, markers don't): the
//   native leading icon (.ytContentMetadataViewModelLeadingIcon — structural,
//   exists on grid lockups even before the text pass) is primary; the views
//   marker ([data-yt-tweaks-views]) is the fallback. grid-styling registers BEFORE
//   text-shorten, so markers may not exist yet on the first pass — the structural
//   anchor keeps the split stable. No anchor → row stays mixed (graceful).
//
// * Measurement (mixed): a temporary class turns the row into a nowrap, max-content box;
//   its rect width is the full single-line content width. The class is added to ALL
//   collected rows first, then all widths are read, then the class is removed — one layout
//   pass instead of one per row. The break element is hidden via CSS while measuring (a
//   block-level break would make max-content the MAX of both lines, not their sum).
//
// * No node moves — the effect is one inserted element + one marker attribute + CSS
//   (ADR 0001 marker pattern): restore removes all breaks + markers, re-runs re-insert.
//   Mutations happen ONLY when a row's decision changes, so the childList observer does not
//   loop on its own passes (the measure class is an attribute mutation, which the observer
//   ignores).
//
// * Re-evaluation: viewport resizes and late font loads change text widths without a DOM
//   mutation — a debounced window resize listener plus a one-shot document.fonts.ready hook
//   re-run the pass. Both are lazy, module-wide and inert after restore (active flag); the
//   page guard keeps them from touching watch/search recommendation rows.
//
// ! Do not move the measurement into CSS: "does the content fit one line?" is a content
//   length, not a viewport/container query — it cannot be expressed with CSS selectors.
//   The forced nowrap is the only reliable check (it also covers native clipping).

/** Class on the inserted break element (restore removes all of them). */
export const ROWBREAK_CLASS = "yt-tweaks-rowbreak";

/** Marker attribute on a row whose metadata is split (drives the companion CSS). */
export const ROW_MARKER = "data-yt-tweaks-metasplit";

/** Temporary class used only during the single-line width measurement. */
export const MEASURE_CLASS = "yt-tweaks-measure";

/** Selector matching lockup metadata rows on grid pages (badge wrap rows filtered in-pass). */
const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";

/** Anchor candidates for the line break, in priority order (leading icon → views marker). */
const ANCHOR_SELECTOR = ".ytContentMetadataViewModelLeadingIcon, [data-yt-tweaks-views]";

/** Sub-pixel tolerance for the fit decision (layout rounding, space collapsing at breaks). */
const SPLIT_TOLERANCE_PX = 0.5;

/** Debounce for the viewport-resize re-evaluation. */
const RESIZE_DEBOUNCE_MS = 120;

/** Pages whose grids this feature owns (mirrors the feature registration). */
const SUPPORTED_PAGES: ReadonlySet<string> = new Set(["home", "subscriptions", "channel"]);

/** Host that carries the published centered insets (inherited by the metadata row). */
const INSET_HOST_SELECTOR = "ytd-rich-item-renderer .ytLockupMetadataViewModelHost";

/**
 * Gate that keeps the measured pass off the per-mutation hot path (see layout-version.ts).
 *
 * * The safety interval is intentionally short: font/width changes can arrive without a DOM
 *   mutation, and an unsplit row is more visible than a slightly stale one.
 */
const measureGate = createMeasureGate(1500);

/** True while the pass is active (drives the resize/font re-runs; cleared by restore). */
let active = false;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;
let resizeHooked = false;
let fontsHooked = false;

/**
 * Decides whether the metadata row needs the dedicated line 2.
 *
 * Exported for unit tests — pure width comparison, no DOM.
 *
 * @param contentWidth   - Measured single-line content width of the row.
 * @param availableWidth - Content-box width of the row.
 * @returns True when the content does not fit on one line.
 */
export function shouldSplitContent(contentWidth: number, availableWidth: number): boolean {
    return availableWidth > 0 && contentWidth > availableWidth + SPLIT_TOLERANCE_PX;
}

/**
 * Resolves the break anchor of a row.
 *
 * @param row - The metadata row.
 * @returns The anchor element, or null when the row is not eligible (badge row, no anchor,
 *          or nothing on line 1).
 */
function resolveAnchor(row: HTMLElement): HTMLElement | null {
    if (row.querySelector(".ytContentMetadataViewModelBadge")) return null;
    const anchor = row.querySelector<HTMLElement>(ANCHOR_SELECTOR);
    if (!anchor) return null;
    if (anchor === row.firstElementChild) return null;
    return anchor;
}

/**
 * Reads the row's available content-box width.
 *
 * * Centered layouts (default): the insets are read from the host's INLINE custom properties
 *   instead of `getComputedStyle(row)` — grid-styling applies exactly those variables as the
 *   row's `padding-inline`, and reading them cannot trigger a style recalculation (which
 *   `getComputedStyle` can, once per row and pass).
 * * Non-centered layouts keep YouTube's native row padding, so the computed style is still the
 *   only authoritative source there (rare branch, and the pass itself is version-gated).
 *
 * @param row - The metadata row.
 * @returns Usable width in px (0 when the row is not rendered).
 */
function availableWidth(row: HTMLElement): number {
    const rect = row.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const host = row.closest<HTMLElement>(INSET_HOST_SELECTOR);
    const insetLeft = host?.style.getPropertyValue(INSET_LEFT_PROP) ?? "";
    const insetRight = host?.style.getPropertyValue(INSET_RIGHT_PROP) ?? "";
    if (insetLeft !== "" || insetRight !== "") {
        return rect.width - parsePx(insetLeft) - parsePx(insetRight);
    }
    const style = getComputedStyle(row);
    return rect.width - parsePx(style.paddingLeft) - parsePx(style.paddingRight);
}

/**
 * Parses a computed px length (jsdom returns an empty string for unset values).
 *
 * @param value - Computed CSS length.
 * @returns Numeric px value (0 when unparseable).
 */
function parsePx(value: string): number {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Ensures the row is split: marker + one break directly before the views unit.
 *
 * Idempotent — no DOM mutation when the break already sits at the anchor. A stale/misplaced
 * break (e.g. after a partial YouTube re-render) is removed and re-inserted.
 *
 * @param row    - The metadata row.
 * @param anchor - The element that must start line 2.
 */
function ensureRowSplit(row: HTMLElement, anchor: HTMLElement): void {
    // ? Parent guard NOT added: `resolveAnchor` uses `row.querySelector`, so it could return a
    //   nested descendant and `insertBefore` would throw NotFoundError. The `lockup-meta-split`
    //   fixture (captured 2026-10-24) places every leading icon and views marker as a DIRECT
    //   child of the row, so the failure is not reproducible; revisit only with a fixture that
    //   shows a nested anchor (checked 2026-11-29).
    const existing = row.querySelector<HTMLElement>(`.${ROWBREAK_CLASS}`);
    if (existing && existing.nextElementSibling === anchor) {
        if (!row.hasAttribute(ROW_MARKER)) row.setAttribute(ROW_MARKER, "1");
        return;
    }
    if (existing) existing.remove();
    const brk = document.createElement("span");
    brk.className = ROWBREAK_CLASS;
    brk.setAttribute("aria-hidden", "true");
    row.insertBefore(brk, anchor);
    row.setAttribute(ROW_MARKER, "1");
}

/**
 * Returns a row to the one-line state (removes break + marker). No-op when already clean.
 *
 * @param row - The metadata row.
 */
function clearRow(row: HTMLElement): void {
    row.querySelectorAll(`.${ROWBREAK_CLASS}`).forEach((el) => el.remove());
    row.removeAttribute(ROW_MARKER);
}

/** Removes all break elements, row markers and leaked measurement classes. */
function clearAllRows(): void {
    document.querySelectorAll(`.${ROWBREAK_CLASS}`).forEach((el) => el.remove());
    document.querySelectorAll(`[${ROW_MARKER}]`).forEach((row) => row.removeAttribute(ROW_MARKER));
    document.querySelectorAll(`.${MEASURE_CLASS}`).forEach((row) => row.classList.remove(MEASURE_CLASS));
}

/**
 * Re-runs the pass for the CURRENT page context.
 *
 * * The resize/font hooks outlive a single page: the registry does not restore features on
 *   SPA navigation, so a stale scheduled callback must not split watch/search recommendation
 *   rows (out of scope). The page guard + the current ctx settings also cover a settings
 *   object that was replaced while another page was active.
 */
function rerunOnCurrentPage(): void {
    if (!active) return;
    let ctx: PageCtx;
    try {
        ctx = getPageCtx();
    } catch {
        return;
    }
    if (!SUPPORTED_PAGES.has(ctx.page)) return;
    runMetaSplit(ctx.settings);
}

/** Re-runs the pass after a debounced viewport resize (no-op after restore). */
function scheduleResizeRun(): void {
    if (!active) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        resizeTimer = null;
        rerunOnCurrentPage();
    }, RESIZE_DEBOUNCE_MS);
}

/** Lazily installs the one-time resize/font re-evaluation hooks. */
function hookReevaluation(): void {
    if (!resizeHooked) {
        resizeHooked = true;
        window.addEventListener("resize", scheduleResizeRun);
    }
    if (!fontsHooked) {
        fontsHooked = true;
        // * Late font loads change text widths without a DOM mutation. Guarded — jsdom (unit
        //   tests) has no FontFaceSet.
        const fonts = document.fonts;
        if (fonts && fonts.ready) {
            fonts.ready
                .then(() => {
                    rerunOnCurrentPage();
                })
                .catch(() => {
                    // * A rejected fonts.ready must never surface as an unhandled rejection.
                });
        }
    }
}

/** One row's mixed-mode measurement plan. */
interface RowPlan {
    row: HTMLElement;
    anchor: HTMLElement;
    available: number;
    content: number;
}

/**
 * Runs the meta-line pass for the current page.
 *
 * * Incremental calls are gated on the layout version (see layout-version.ts) — a pass that
 *   only carried unrelated DOM churn skips the per-row rect reads and the batched nowrap
 *   measurement entirely.
 *
 * @param settings - The current settings.
 * @param opts     - `incremental: true` for registry/observer passes (gate applies).
 */
export function runMetaSplit(settings: Settings, opts?: { incremental?: boolean }): void {
    const styling = settings.styling;
    if (!styling.enabled) {
        restoreMetaSplit();
        return;
    }
    const mode = styling.metaLayout;
    if (mode !== "mixed" && mode !== "split") {
        // * Defensive: validation rejects unknown values. Never leave a stale split behind.
        active = false;
        clearAllRows();
        return;
    }
    if (!measureGate.shouldRun(opts?.incremental)) return;

    active = true;
    hookReevaluation();

    const rows = Array.from(document.querySelectorAll<HTMLElement>(ROW_SELECTOR));

    if (mode === "split") {
        let split = 0;
        for (const row of rows) {
            const anchor = resolveAnchor(row);
            if (!anchor) {
                clearRow(row);
                continue;
            }
            ensureRowSplit(row, anchor);
            split++;
        }
        if (isDebugEnabled()) {
            log.debug(SCOPES.RUN, "meta-split pass", { mode, rows: rows.length, split });
        }
        return;
    }

    // * mixed: collect → measure → decide.
    const plans: RowPlan[] = [];
    for (const row of rows) {
        const anchor = resolveAnchor(row);
        if (!anchor) {
            clearRow(row);
            continue;
        }
        const available = availableWidth(row);
        // * Unrendered/virtualized rows measure 0 — keep their last state; the next observer
        //   pass after they render re-decides.
        if (available <= 0) continue;
        plans.push({ row, anchor, available, content: 0 });
    }

    if (plans.length > 0) {
        // * One batched layout pass: write the measure class everywhere, then read all
        //   widths, then remove it. The CSS hides an existing break while measuring.
        //   try/finally: an exception must never leave a row in the nowrap/max-content state.
        try {
            for (const plan of plans) plan.row.classList.add(MEASURE_CLASS);
            for (const plan of plans) plan.content = plan.row.getBoundingClientRect().width;
        } finally {
            for (const plan of plans) plan.row.classList.remove(MEASURE_CLASS);
        }
    }

    let split = 0;
    for (const plan of plans) {
        if (shouldSplitContent(plan.content, plan.available)) {
            ensureRowSplit(plan.row, plan.anchor);
            split++;
        } else {
            clearRow(plan.row);
        }
    }

    if (isDebugEnabled()) {
        log.debug(SCOPES.RUN, "meta-split pass", {
            mode,
            rows: rows.length,
            measured: plans.length,
            split,
        });
    }
}

/** Removes all inserted break elements + row markers (live-apply / kill-switch restore). */
export function restoreMetaSplit(): void {
    active = false;
    measureGate.reset();
    if (resizeTimer) {
        clearTimeout(resizeTimer);
        resizeTimer = null;
    }
    // * Detach the resize listener — the kill-switch promises a clean state (KON-3).
    //   `hookReevaluation` re-attaches it on the next active run.
    if (resizeHooked) {
        window.removeEventListener("resize", scheduleResizeRun);
        resizeHooked = false;
    }
    clearAllRows();
}

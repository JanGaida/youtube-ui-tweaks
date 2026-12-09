import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { StartpageSettings, GridColumnsPreset } from "../settings";
import log, { isDebugEnabled, SCOPES } from "../log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: startpage-grid feature — grid column-count override (home/subscriptions/channel)
// ─────────────────────────────────────────────────────────────────────────────
// * Overrides the video column count on grid pages via YouTube's CSS variable
//   --ytd-rich-grid-items-per-row on ytd-rich-grid-renderer.
//   Applies to home/subscriptions/channel (same pages as grid-styling).
// * The loading skeleton (#home-container-media) is set to the same column count
//   so the placeholder cards don't reflow on load (selectors adopted from
//   R4ULtv/youtube-grid-layout-changer; verify live when the DOM changes).
// * `default` preset → NO override (YT-native responsive). All other presets
//   ("1"–"10", custom) → emit CSS rules.
//
// * Two column modes (design-contracts.md):
//   - "static": one fixed count at every window width (original behavior).
//   - "dynamic": the count shrinks with the window so item size stays roughly constant.
//     Item width is grid width / columns (16:9 thumbnail → height follows), so a constant
//     item size requires columns proportional to width:
//       N(W) = clamp(round(baseN * W / baseWidth), 1, baseN)
//     Equivalent to "one column less per (baseWidth / baseN) px" — 8 columns @ 1920 px
//     yields 8→7→6→…→1 in 240 px stairs. Floor is 1 column (no setting).
//   - Dynamic CSS is emitted as one @media range per stair (instant, flicker-free on
//     resize, incl. the skeleton) AND mirrored into the inline variable on a debounced
//     resize listener (Polymer reads the inline property — see startpageGridRun).

/** Preset → fixed column count (custom is resolved separately). */
const PRESET_COLUMNS: Record<Exclude<GridColumnsPreset, "default" | "custom">, number> = {
    "1": 1,
    "2": 2,
    "3": 3,
    "4": 4,
    "5": 5,
    "6": 6,
    "7": 7,
    "8": 8,
    "9": 9,
    "10": 10,
};

/** Min/max for customColumns (defense-in-depth next to the validator). */
const MIN_COLUMNS = 1;
const MAX_COLUMNS = 10;

/** Allowed reference-width range in dynamic mode (defense-in-depth next to the validator). */
export const MIN_BASE_WIDTH = 800;
export const MAX_BASE_WIDTH = 3840;
/** Fallback reference width when the saved value is unusable. */
const DEFAULT_BASE_WIDTH = 1920;

/** Selector for the rich-grid renderer (carries the Polymer variable). */
const GRID_SEL = "ytd-rich-grid-renderer";
/** Marker attribute for restore (on ytd-rich-grid-renderer). */
const GRID_ATTR = "data-yt-tweaks-grid-columns";

/** Skeleton card width-override rule — emitted once, independent of the column mode. */
const SKELETON_ITEM_RULE = `#home-container-media > .rich-grid-media-skeleton { width: auto !important; min-width: 0 !important; max-width: none !important; margin-inline: 0 !important; flex: none !important; }`;

/** Dynamic-mode resize debounce (CSS media ranges paint instantly; this only syncs Polymer). */
const RESIZE_DEBOUNCE_MS = 120;

/** One stair of the dynamic mapping: inclusive viewport-width interval → column count. */
export interface ColumnRange {
    /** Inclusive lower bound in px; absent = unbounded below (first stair). */
    min?: number;
    /** Inclusive upper bound in px; absent = unbounded above (last stair). */
    max?: number;
    /** Column count inside the interval. */
    n: number;
}

/**
 * Clamps a raw column count to the supported range [1, 10].
 *
 * @param n - Raw candidate count.
 * @returns The clamped integer count.
 */
function clampColumns(n: number): number {
    return Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, Math.floor(n) || MIN_COLUMNS));
}

/**
 * Resolves the reference width (dynamic mode) from the slice, clamped to the allowed range.
 *
 * @param s - The startpage settings slice.
 * @returns The reference width in px (never below MIN_BASE_WIDTH / above MAX_BASE_WIDTH).
 */
function resolveBaseWidth(s: StartpageSettings): number {
    const n = Number(s.baseWidth);
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_BASE_WIDTH;
    return Math.max(MIN_BASE_WIDTH, Math.min(MAX_BASE_WIDTH, Math.round(n)));
}

/**
 * Resolves the base (maximum) column count from the preset.
 *
 * - `"1"`–`"10"` → fixed value from PRESET_COLUMNS.
 * - `custom` → `customColumns`, clamped to [1, 10].
 * - `default` → 3 (never applied — the caller emits no rules for default;
 *   the fallback exists only as defense-in-depth).
 *
 * @param s - The startpage settings slice.
 * @returns The resolved column count.
 */
export function resolveBaseColumns(s: StartpageSettings): number {
    if (s.columnsPreset === "custom") {
        return clampColumns(Number(s.customColumns));
    }
    if (s.columnsPreset === "default") return 3;
    return PRESET_COLUMNS[s.columnsPreset] ?? 3;
}

/**
 * Resolves the effective column count for a given viewport width (dynamic mode).
 *
 * `N(W) = clamp(round(baseN * W / baseWidth), 1, baseN)` — never exceeds the configured
 * count (windows wider than `baseWidth` keep the base), never drops below 1 column.
 * Non-finite / non-positive inputs fall back to the base count.
 *
 * @param baseN        - Base column count (the configured maximum).
 * @param baseWidth    - Reference width in px at which `baseN` applies.
 * @param viewportWidth - Current viewport width in px.
 * @returns The effective column count for that width.
 */
export function resolveDynamicColumns(baseN: number, baseWidth: number, viewportWidth: number): number {
    const base = clampColumns(baseN);
    const ref = Number(baseWidth);
    const width = Number(viewportWidth);
    if (!Number.isFinite(ref) || ref <= 0) return base;
    if (!Number.isFinite(width) || width <= 0) return base;
    return Math.max(MIN_COLUMNS, Math.min(base, Math.round((base * width) / ref)));
}

/**
 * Builds the dynamic-mode stairs: one inclusive width interval per column count.
 *
 * Boundaries are derived from `Math.round` semantics (x.5 rounds up), so the ranges are
 * exactly the inverse of {@link resolveDynamicColumns}: a width W falls into the range
 * whose `n` equals `resolveDynamicColumns(baseN, baseWidth, W)`. Ranges are ascending in
 * `n`, contiguous, and cover 0..∞.
 *
 * @param baseN     - Base column count (the configured maximum).
 * @param baseWidth - Reference width in px at which `baseN` applies.
 * @returns Ascending, gap-free column ranges.
 */
export function dynamicColumnRanges(baseN: number, baseWidth: number): ColumnRange[] {
    const base = clampColumns(baseN);
    const ref = Number(baseWidth);
    if (!Number.isFinite(ref) || ref <= 0) return [{ n: base }];
    const ranges: ColumnRange[] = [];
    for (let k = MIN_COLUMNS; k <= base; k++) {
        // * round(x) === k iff k-0.5 <= x < k+0.5, with x = base * W / ref.
        const min = k === MIN_COLUMNS ? undefined : Math.ceil((ref * (k - 0.5)) / base);
        const max = k === base ? undefined : Math.ceil((ref * (k + 0.5)) / base) - 1;
        if (min !== undefined && max !== undefined && min > max) continue;
        ranges.push({ min, max, n: k });
    }
    return ranges;
}

/**
 * Renders a range as a CSS `@media` condition; empty for a boundless single range.
 *
 * @param range - The column range.
 * @returns The media condition (without `@media`), or "" when unbounded on both sides.
 */
function mediaCondition(range: ColumnRange): string {
    if (range.min === undefined && range.max === undefined) return "";
    if (range.min === undefined) return `(max-width: ${range.max}px)`;
    if (range.max === undefined) return `(min-width: ${range.min}px)`;
    return `(min-width: ${range.min}px) and (max-width: ${range.max}px)`;
}

/**
 * Builds the grid-variable + skeleton-grid rules for one concrete column count.
 *
 * @param n - Column count.
 * @returns CSS rule strings.
 */
function gridRules(n: number): string[] {
    return [
        // * Video grid: YouTube controls the columns via --ytd-rich-grid-items-per-row.
        `ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: ${n} !important; }`,
        // * Loading skeleton: a separate flex layout with inline 310px sizes. Force its
        //   own grid so the placeholders get the same column count as the loaded grid
        //   (no size jump on load). Selectors adopted from
        //   R4ULtv/youtube-grid-layout-changer.
        `#home-container-media { display: grid !important; grid-template-columns: repeat(${n}, minmax(0, 1fr)) !important; column-gap: 16px; }`,
    ];
}

/**
 * Generates the grid-column-count override CSS from the startpage slice.
 *
 * Emits no rules when disabled or when `columnsPreset === "default"` (YT-native).
 * Static mode emits one fixed `--ytd-rich-grid-items-per-row` + skeleton rules.
 * Dynamic mode emits one `@media` range per stair for both, so the count follows the
 * viewport width without waiting for the JS pass.
 *
 * @param slice - The startpage settings slice.
 * @returns CSS rule strings.
 */
function startpageGridCss(slice: unknown): string[] {
    const s = slice as StartpageSettings;
    if (!s.enabled) return [];
    if (s.columnsPreset === "default") return [];
    const base = resolveBaseColumns(s);
    if (s.columnMode !== "dynamic") {
        return [...gridRules(base), SKELETON_ITEM_RULE];
    }
    const rules: string[] = [];
    for (const range of dynamicColumnRanges(base, resolveBaseWidth(s))) {
        const condition = mediaCondition(range);
        if (!condition) {
            // * Single stair (base = 1) — no media indirection needed.
            rules.push(...gridRules(range.n));
            continue;
        }
        rules.push(
            `@media ${condition} { ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: ${range.n} !important; } }`,
            `@media ${condition} { #home-container-media { display: grid !important; grid-template-columns: repeat(${range.n}, minmax(0, 1fr)) !important; column-gap: 16px; } }`,
        );
    }
    rules.push(SKELETON_ITEM_RULE);
    return rules;
}

/** Viewport width used for the dynamic mapping (0 when unavailable). */
function viewportWidth(): number {
    return typeof window !== "undefined" && Number.isFinite(window.innerWidth) ? window.innerWidth : 0;
}

/**
 * Resolves the column count currently in effect for a slice (static → base, dynamic → width-based).
 *
 * @param s - The startpage settings slice.
 * @returns The effective column count.
 */
function effectiveColumns(s: StartpageSettings): number {
    const base = resolveBaseColumns(s);
    if (s.columnMode !== "dynamic") return base;
    return resolveDynamicColumns(base, resolveBaseWidth(s), viewportWidth());
}

/**
 * Writes the effective column count inline on every rich-grid renderer (+ restore marker).
 *
 * * Idempotent write: the observer re-runs this feature on every pass, and an unconditional
 *   `style.setProperty` / `setAttribute` invalidates style + attribute state each time even
 *   when the value is unchanged. Only touch the DOM when the value actually differs.
 */
function applyColumnsInline(n: number): void {
    const value = String(n);
    for (const grid of document.querySelectorAll<HTMLElement>(GRID_SEL)) {
        if (grid.style.getPropertyValue("--ytd-rich-grid-items-per-row") !== value) {
            grid.style.setProperty("--ytd-rich-grid-items-per-row", value);
        }
        if (grid.getAttribute(GRID_ATTR) !== value) grid.setAttribute(GRID_ATTR, value);
    }
}

// * Module state for the resize sync. `activeSlice` is the activation gate: `run()` sets it,
//   `restore()` clears it. The listener itself is attached once (idempotent) and stays a
//   no-op while inactive — after the kill-switch (restoreAll) or on pages without a grid
//   (runAll does not call restore for pages the feature has no behavior for).
let activeSlice: StartpageSettings | null = null;
let resizeListenerAttached = false;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

/** Resize handler: re-applies the inline variable for the new viewport width (debounced). */
function onViewportResize(): void {
    if (!activeSlice) return;
    if (resizeTimer !== null) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        resizeTimer = null;
        const s = activeSlice;
        if (!s) return;
        applyColumnsInline(effectiveColumns(s));
        if (isDebugEnabled()) {
            log.debug(SCOPES.STARTPAGE, "dynamic columns applied", { viewport: viewportWidth() });
        }
    }, RESIZE_DEBOUNCE_MS);
}

/** Attaches the resize listener once (no-op on repeat calls). */
function ensureResizeListener(): void {
    if (resizeListenerAttached || typeof window === "undefined") return;
    window.addEventListener("resize", onViewportResize);
    resizeListenerAttached = true;
}

/**
 * Run: sets `--ytd-rich-grid-items-per-row` INLINE via JS on every
 * `ytd-rich-grid-renderer` (plus the restore marker).
 *
 * ! Why in addition to the CSS: YouTube's Polymer reads the grid column count
 *   from the custom property via `this.style.getPropertyValue` (inline read),
 *   NOT from the computed stylesheet value. A global `<style>` with `!important`
 *   does not reliably reach Polymer's scoped property resolution → Polymer does
 *   not re-layout on SPA page switches (watch→home) nor on preset changes.
 *   Setting it inline via JS reliably triggers Polymer's property observer.
 *   The MutationObserver (observer.ts) re-applies the inline value on
 *   lazy-loaded grids / SPA re-renders.
 * * Dynamic mode: the value is width-dependent, so the resize listener re-applies it
 *   (CSS media ranges already handle painting; this keeps Polymer's inline value in sync).
 *
 * @param ctx - The page context.
 */
function startpageGridRun(ctx: PageCtx): void {
    const s = ctx.settings.startpage;
    if (!s.enabled || s.columnsPreset === "default") {
        startpageGridRestore();
        return;
    }
    activeSlice = s;
    if (s.columnMode === "dynamic") ensureResizeListener();
    const n = effectiveColumns(s);
    applyColumnsInline(n);
    // * Runs on every observer tick (no idempotency early-return) — guard the string build.
    if (isDebugEnabled()) {
        log.debug(SCOPES.STARTPAGE, "columns applied", { columns: n, mode: s.columnMode, selector: GRID_SEL });
    }
}

/**
 * Restore: deactivates the resize sync and reverts the inline grid variable
 * (removes the marker + the property).
 */
function startpageGridRestore(): void {
    activeSlice = null;
    // * Detach the resize listener: the kill-switch promises a clean state — an inert
    //   listener left installed contradicts that (KON-3).
    if (resizeListenerAttached) {
        window.removeEventListener("resize", onViewportResize);
        resizeListenerAttached = false;
    }
    if (resizeTimer !== null) {
        clearTimeout(resizeTimer);
        resizeTimer = null;
    }
    for (const el of document.querySelectorAll<HTMLElement>(`[${GRID_ATTR}]`)) {
        el.style.removeProperty("--ytd-rich-grid-items-per-row");
        el.removeAttribute(GRID_ATTR);
    }
}

/**
 * Validates the startpage slice.
 *
 * - `customColumns` must be an integer within [1, 10] when `columnsPreset === "custom"`.
 * - `baseWidth` must be an integer within [MIN_BASE_WIDTH, MAX_BASE_WIDTH] when
 *   `columnMode === "dynamic"`.
 *
 * Inactive values are not flagged (same precedent as customColumns).
 *
 * @param slice - The startpage settings slice.
 * @returns Validation errors (empty when all valid).
 */
function validateStartpage(slice: unknown): ValidationError[] {
    const s = slice as StartpageSettings;
    const errors: ValidationError[] = [];
    if (s.columnsPreset === "custom") {
        const n = Number(s.customColumns);
        if (!Number.isFinite(n) || n < MIN_COLUMNS || n > MAX_COLUMNS || !Number.isInteger(n)) {
            errors.push({
                path: "startpage.customColumns",
                message: `Must be an integer between ${MIN_COLUMNS} and ${MAX_COLUMNS}`,
            });
        }
    }
    if (s.columnMode === "dynamic") {
        const w = Number(s.baseWidth);
        if (!Number.isFinite(w) || w < MIN_BASE_WIDTH || w > MAX_BASE_WIDTH || !Number.isInteger(w)) {
            errors.push({
                path: "startpage.baseWidth",
                message: `Must be an integer between ${MIN_BASE_WIDTH} and ${MAX_BASE_WIDTH}`,
            });
        }
    }
    return errors;
}

/**
 * Startpage-grid feature: overrides the number of video columns on the homepage
 * grid (home/subscriptions/channel).
 *
 * * Mechanism: CSS-only via `--ytd-rich-grid-items-per-row` on
 *   `ytd-rich-grid-renderer` (verified — see gist boydaihungst). Skeleton
 *   selectors (`#home-container-media`, `.rich-grid-media-skeleton`) are
 *   borrowed from R4ULtv/youtube-grid-layout-changer — live-verify.
 * ~ DECISION-LOG: `default` preset = no override (YT-native responsive); the
 *   numeric presets `"1"`–`"10"` and `custom` (via `customColumns`) emit the
 *   grid-variable + skeleton-grid rules. `columnMode:"dynamic"` scales the count with
 *   the viewport width (formula + stairs: design-contracts.md).
 */
export const startpageGridFeature: Feature = {
    id: "startpage-grid",
    settingsPath: "startpage",
    pages: {
        home: { css: startpageGridCss, run: startpageGridRun, restore: startpageGridRestore },
        subscriptions: { css: startpageGridCss, run: startpageGridRun, restore: startpageGridRestore },
        channel: { css: startpageGridCss, run: startpageGridRun, restore: startpageGridRestore },
    },
    liveApplyKeys: [
        "startpage.enabled",
        "startpage.columnsPreset",
        "startpage.customColumns",
        "startpage.columnMode",
        "startpage.baseWidth",
    ],
    validate: validateStartpage,
};

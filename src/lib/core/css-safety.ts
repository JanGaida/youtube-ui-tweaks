// ─────────────────────────────────────────────────────────────────────────────
// MARK: CSS value safety — normalize settings at the CSS boundary
// ─────────────────────────────────────────────────────────────────────────────
// * Settings can be hand-edited, imported or adopted from another tab. The feature
//   builders interpolate them straight into CSS declarations, so a junk value would
//   either emit an invalid rule or escape the documented range. These pure helpers
//   whitelist (enums) or clamp (numbers) the value right before it reaches a rule.
// * Valid stored values pass through unchanged — the helpers only replace values that
//   were never producible through the panel with the field's shipped default.

// ─── Bounds mirrored from the catalog (gui/model/catalog.ts) ─────────────────

/** Title clamp count bounds (`styling.titleMaxLines`; 99 = all lines). */
export const TITLE_MAX_LINES_MIN = 1;
export const TITLE_MAX_LINES_MAX = 99;
export const TITLE_MAX_LINES_DEFAULT = 3;

/** Meta-icon size bounds in em (`textShorten.icons.sizeEm`). */
export const META_ICON_SIZE_EM_MIN = 0.5;
export const META_ICON_SIZE_EM_MAX = 2;
export const META_ICON_SIZE_EM_DEFAULT = 0.9;

/** Masthead search width bounds in vw (`styling.masthead.searchWidthPct`). */
export const MASTHEAD_SEARCH_WIDTH_PCT_MIN = 20;
export const MASTHEAD_SEARCH_WIDTH_PCT_MAX = 80;
export const MASTHEAD_SEARCH_WIDTH_PCT_DEFAULT = 30;

/**
 * Returns `value` when it is one of `allowed`, else `fallback`.
 *
 * @param value    - Raw persisted value.
 * @param allowed  - Whitelisted CSS values for the field.
 * @param fallback - Shipped default (must be part of `allowed`).
 * @returns A value safe to interpolate into a declaration.
 */
export function normalizeAlign<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Parses a numeric leaf (number or numeric string) into a finite number; NaN otherwise. */
function toFiniteNumber(value: unknown): number {
    const parsed =
        typeof value === "number"
            ? value
            : typeof value === "string" && value.trim() !== ""
              ? Number(value)
              : Number.NaN;
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/** Clamps a finite number into [min, max]; non-finite values fall back. */
function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
    const parsed = toFiniteNumber(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

/**
 * Normalizes the title clamp count.
 *
 * * `titleMaxLines` is stored as a string enum ("1".."4", "99"); a hand-edited number or
 *   junk falls back/clamps so `line-clamp` and the `min-height: calc()` never see junk.
 *
 * @param value    - Raw persisted value.
 * @param fallback - Shipped default (3 lines).
 * @returns An integer in [1, 99].
 */
export function normalizeMaxLines(value: unknown, fallback = TITLE_MAX_LINES_DEFAULT): number {
    const parsed = toFiniteNumber(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(TITLE_MAX_LINES_MAX, Math.max(TITLE_MAX_LINES_MIN, Math.round(parsed)));
}

/**
 * Normalizes a length in em.
 *
 * @param value    - Raw persisted value.
 * @param min      - Lower bound (inclusive).
 * @param max      - Upper bound (inclusive).
 * @param fallback - Shipped default.
 * @returns A finite value inside the bounds.
 */
export function normalizeEm(
    value: unknown,
    min = META_ICON_SIZE_EM_MIN,
    max = META_ICON_SIZE_EM_MAX,
    fallback = META_ICON_SIZE_EM_DEFAULT,
): number {
    return clampFinite(value, min, max, fallback);
}

/**
 * Normalizes a percentage/width in vw.
 *
 * @param value    - Raw persisted value.
 * @param min      - Lower bound (inclusive).
 * @param max      - Upper bound (inclusive).
 * @param fallback - Shipped default.
 * @returns A finite value inside the bounds.
 */
export function normalizePct(
    value: unknown,
    min = MASTHEAD_SEARCH_WIDTH_PCT_MIN,
    max = MASTHEAD_SEARCH_WIDTH_PCT_MAX,
    fallback = MASTHEAD_SEARCH_WIDTH_PCT_DEFAULT,
): number {
    return clampFinite(value, min, max, fallback);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Stepper unit resolution and display conversion
// ─────────────────────────────────────────────────────────────────────────────
// * A stepper stores its value in the catalog's canonical unit. `unitAlternatives`
//   declares display-only units that a field may switch to (design-contracts.md): the rem
//   spacing fields offer `px` with factor 10, because YouTube's root font size is 10 px.
//   Switching the display unit never touches the stored number — `toCanonicalValue`
//   converts typed input back into the canonical unit, so the persisted setting and the
//   generated CSS stay identical.
// * Storage-unit steppers (`unitMode: "storage"`) keep the number in the active unit
//   instead; `convertUnitValue` converts it on a unit switch so the rendered width stays
//   the same (design-contracts.md).

import { YT_ROOT_FONT_PX } from "../../core/settings";

/** One display unit a stepper can switch to. */
export interface StepperUnitAlternative {
    /** Unit shown instead of the canonical unit (e.g. `"px"`). */
    readonly unit: string;
    /** Multiplier from the canonical unit to this unit (`rem → px` = 10). */
    readonly factor: number;
}

/** The unit a stepper currently renders: label plus canonical→display multiplier. */
export interface StepperUnit {
    readonly unit: string;
    readonly factor: number;
}

/**
 * The one shipped display alternative: rem ↔ px for the four spacing fields.
 *
 * * Factor 10 documents YouTube's 10 px root font size (the same constant the legacy
 *   settings migration uses), so the switch is visually exact.
 */
export const REM_PX_ALTERNATIVE: readonly StepperUnitAlternative[] = [{ unit: "px", factor: 10 }];

/** Canonical values are rendered/scaled with factor 1. */
const CANONICAL_FACTOR = 1;

/**
 * Rounds a converted value to four decimals.
 *
 * * `0.3 * 10` yields `2.9999999999999996`; without rounding the switch would show
 *   garbage digits and write them back into the settings JSON.
 *
 * @param value - Raw arithmetic result.
 * @returns The value rounded to at most four decimals.
 */
function round4(value: number): number {
    return Number(value.toFixed(4));
}

/**
 * Rounds a converted value to six decimals.
 *
 * * Unit switches keep more precision than the panel shows (four decimals), so switching
 *   px → rem → vw → px returns to the original width instead of accumulating display
 *   rounding drift.
 *
 * @param value - Raw arithmetic result.
 * @returns The value rounded to at most six decimals.
 */
function round6(value: number): number {
    return Number(value.toFixed(6));
}

/**
 * Resolves the unit a stepper renders from the stored preference.
 *
 * @param canonical   - The field's canonical unit (catalog `unit`, e.g. `"rem"`).
 * @param alternatives - Display units the field offers (`undefined` → canonical only).
 * @param stored      - Persisted unit preference for this field (untrusted).
 * @returns The matching alternative, or the canonical unit with factor 1.
 */
export function resolveStepperUnit(
    canonical: string,
    alternatives: readonly StepperUnitAlternative[] | undefined,
    stored: unknown,
): StepperUnit {
    const match = alternatives?.find(
        (alternative) => alternative.unit === stored && Number.isFinite(alternative.factor) && alternative.factor > 0,
    );
    return match ? { unit: match.unit, factor: match.factor } : { unit: canonical, factor: CANONICAL_FACTOR };
}

/**
 * Converts a canonical stored value into the unit the stepper displays.
 *
 * @param canonical - Stored value in the canonical unit.
 * @param factor    - Canonical→display multiplier.
 * @returns The display value, rounded to four decimals.
 */
export function toDisplayValue(canonical: number, factor: number): number {
    return round4(canonical * factor);
}

/**
 * Converts a display-space value back into the canonical stored value.
 *
 * @param display - Value in the displayed unit.
 * @param factor  - Canonical→display multiplier.
 * @returns The canonical value, rounded to four decimals.
 */
export function toCanonicalValue(display: number, factor: number): number {
    return round4(display / factor);
}

/**
 * Converts a stored value between real CSS units (px / rem / vw).
 *
 * * Pivot through px: `rem` uses YouTube's 10 px root font size, `vw` uses the supplied
 *   viewport width. The result is rounded to four decimals.
 * * Unknown units, a non-positive viewport width or non-finite input return the value
 *   unchanged, so a broken unit preference can never destroy the stored number.
 *
 * @param value         - Numeric value in the source unit.
 * @param from          - Source unit (`px`, `rem`, `vw`).
 * @param to            - Target unit (`px`, `rem`, `vw`).
 * @param viewportWidth - Current viewport width in px (for `vw`).
 * @returns The converted value in the target unit.
 */
export function convertUnitValue(value: number, from: string, to: string, viewportWidth: number): number {
    if (!Number.isFinite(value) || from === to) return value;
    if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return value;

    const pxPerUnit = (unit: string): number | null => {
        if (unit === "px") return 1;
        if (unit === "rem") return YT_ROOT_FONT_PX;
        if (unit === "vw") return viewportWidth / 100;
        return null;
    };
    const fromPx = pxPerUnit(from);
    const toPx = pxPerUnit(to);
    if (fromPx === null || toPx === null) return value;

    const px = value * fromPx;
    const converted = px / toPx;
    return Number.isFinite(converted) ? round6(converted) : value;
}

/**
 * Scales a stepper range into the displayed unit.
 *
 * * `0–5 / 0.1 rem` becomes `0–50 / 1 px`; `0–2 / 0.05 rem` becomes `0–20 / 0.5 px`.
 *
 * @param min    - Canonical lower bound.
 * @param max    - Canonical upper bound.
 * @param step   - Canonical step size.
 * @param factor - Canonical→display multiplier.
 * @returns The range in display units, rounded to four decimals.
 */
export function scaleStepperRange(
    min: number,
    max: number,
    step: number,
    factor: number,
): { min: number; max: number; step: number } {
    return { min: round4(min * factor), max: round4(max * factor), step: round4(step * factor) };
}

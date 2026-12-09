// ─────────────────────────────────────────────────────────────────────────────
// MARK: Stepper decimal math
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Number of decimal places a step uses (0.1 → 1, 0.05 → 2, 1 → 0).
 *
 * * `toFixed(10)` normalizes exponent forms (`1e-7`) before trimming, so the count is
 *   stable for every step the catalog uses.
 *
 * @param step - Positive step size.
 * @returns Decimal places to round to.
 */
export function stepPrecision(step: number): number {
    if (!Number.isFinite(step) || step === 0) return 0;
    const text = step.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
    const dot = text.indexOf(".");
    return dot === -1 ? 0 : text.length - dot - 1;
}

/**
 * Rounds an arithmetic result to the step's decimal precision.
 *
 * * Repeated `+ 0.1` steps otherwise drift into values like `0.30000000000000004`,
 *   which leak into the settings store and the CSS output.
 *
 * @param value - Raw arithmetic result.
 * @param step  - Step size whose precision is used.
 * @returns The value rounded to the step precision.
 */
export function roundToStep(value: number, step: number): number {
    const factor = 10 ** stepPrecision(step);
    return Math.round(value * factor) / factor;
}

/**
 * Clamps a display-space value into the stepper's range.
 *
 * * `max` may be `Infinity` (unbounded steppers keep their `+` button active) — then only the
 *   lower bound applies. Non-finite values pass through so the caller can keep the invalid
 *   input state instead of silently writing a fallback.
 *
 * @param value - Candidate display value (e.g. a converted unit-switch value).
 * @param min   - Lower bound (inclusive).
 * @param max   - Upper bound (inclusive), or `Infinity` when unbounded.
 * @returns The clamped value.
 */
export function clampToRange(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return value;
    const upper = Number.isFinite(max) ? Math.min(max, value) : value;
    return Math.max(min, upper);
}

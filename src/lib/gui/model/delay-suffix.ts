// ─────────────────────────────────────────────────────────────────────────────
// MARK: Delay suffix — locale-formatted seconds for segmented option pills
// ─────────────────────────────────────────────────────────────────────────────
// * The preview-delay presets render their numeric value as the pill's second line, so the
//   value lives next to the label instead of in the field description. The formatting is
//   locale-aware because the decimal separator differs (DE "0,5s" / EN "0.5s") and must stay
//   `<number><unit>` without a space (design-contracts.md).

import type { GuiLocale } from "../i18n-translations";

/**
 * Formats a millisecond delay as the segmented control's second line.
 *
 * * One fraction digit is exact for every value the 100 ms stepper can produce.
 * * Non-finite or negative input fails safe to `0` — the pill must never show "NaN".
 *
 * @param ms     - Delay in milliseconds.
 * @param locale - GUI locale used for the decimal separator.
 * @returns Parenthesized seconds, e.g. `(0,5s)` (DE) or `(0.5s)` (EN).
 */
export function formatDelaySuffix(ms: number, locale: GuiLocale): string {
    const safe = typeof ms === "number" && Number.isFinite(ms) ? Math.max(0, ms) : 0;
    const seconds = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(safe / 1000);
    return `(${seconds}s)`;
}

import type { TextShortenSettings } from "../settings";
import { UNIT_GAP_ATTR, resolveUnitGap } from "../text";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: unit-gap — exact pixel gap between value and unit (marker-driven CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * The text pass (text.ts) renders a custom gap as a
//   `[data-yt-tweaks-unit-gap="Npx"]` span around the unit (literal spaces cannot express
//   an exact px width). This helper emits the matching margin rules — pure CSS,
//   re-render-safe, no inline styles (ADR 0001 / design-contracts.md).
//
// * `none` and `whitespace` need no CSS: text.ts joins them with "" / " " directly.

/**
 * Builds the CSS rules for the configured pixel gaps (deduplicated).
 *
 * @param slice   - The textShorten settings slice.
 * @param enabled - False disables the whole views/date zone (design-contracts.md).
 * @returns CSS rule strings (empty when both gaps are none/whitespace).
 */
export function unitGapCss(slice: unknown, enabled = true): string[] {
    if (!enabled) return [];
    const s = slice as TextShortenSettings | undefined;
    const gaps = new Set<number>();
    for (const [mode, px] of [
        [s?.dateGap, s?.dateGapPx],
        [s?.viewsGap, s?.viewsGapPx],
    ] as const) {
        const resolved = resolveUnitGap(mode, px);
        if (resolved.mode === "custom") gaps.add(resolved.px);
    }
    return [...gaps].map(
        (px) =>
            `.ytContentMetadataViewModelMetadataText [${UNIT_GAP_ATTR}="${px}px"] { margin-inline-start: ${px}px !important; }`,
    );
}

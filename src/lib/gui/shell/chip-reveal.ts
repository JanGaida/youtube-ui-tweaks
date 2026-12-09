// ─────────────────────────────────────────────────────────────────────────────
// MARK: Chip reveal — scroll the section-chip track only when needed
// ─────────────────────────────────────────────────────────────────────────────
// * v12 behavior: an active chip that is already inside the track's padded viewport must not
//   move the track. Only a chip that crosses the 8 px padding edge reveals itself.
// * Pure rect math (no DOM) so the reveal rule is unit-testable.

/** Minimal horizontal rectangle shape (a DOMRect satisfies it). */
export interface ChipRect {
    left: number;
    right: number;
}

/**
 * Computes the new track `scrollLeft` needed to reveal a chip, or null when it is visible.
 *
 * @param track      - The scroll track's viewport rect.
 * @param chip       - The chip's rect (current layout, before scrolling).
 * @param scrollLeft - The track's current scrollLeft.
 * @param pad        - Minimum free space to keep at the track edges, in px.
 * @returns The target scrollLeft (caller clamps at 0), or null when no scroll is needed.
 */
export function chipRevealTarget(track: ChipRect, chip: ChipRect, scrollLeft: number, pad = 8): number | null {
    if (chip.left < track.left + pad) {
        return scrollLeft + (chip.left - track.left) - pad;
    }
    if (chip.right > track.right - pad) {
        return scrollLeft + (chip.right - track.right) + pad;
    }
    return null;
}

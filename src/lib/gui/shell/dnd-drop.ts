// ─────────────────────────────────────────────────────────────────────────────
// MARK: DnD math — pure insertion and auto-scroll rules for row reordering
// ─────────────────────────────────────────────────────────────────────────────
// * Framework-free so the pointer-reorder contract is unit-testable without a DOM.
//   `DragList` owns the preview order and measures rows in layout space; these
//   helpers only decide the insertion slot and the auto-scroll step at the
//   content edges.

/** Drag payload family — rows only accept drops inside their own list. */
export type DragType = "entry" | "group" | "button";

/** Drop side relative to the hovered row (kept for the consumer callback). */
export type DropPosition = "before" | "after";

/** Minimal vertical layout rectangle of one row (offsetTop/offsetHeight). */
export interface SlotRect {
    top: number;
    height: number;
}

/** Edge band in CSS px that triggers auto-scrolling. */
export const AUTO_SCROLL_EDGE = 56;

/** Maximum auto-scroll step in CSS px per animation frame. */
export const AUTO_SCROLL_MAX = 14;

/** Dead band around a row midpoint that keeps the current insertion stable. */
export const INSERTION_HYSTERESIS = 4;

/**
 * Resolves the insertion index among the list's non-dragged rows.
 *
 * The index is the number of row midpoints above the pointer, i.e. `0` inserts
 * before the first remaining row and `slots.length` inserts after the last.
 * A 4 px dead band around the crossed midpoint prevents flicker while the
 * preview reflow animates.
 *
 * @param slots      - Non-dragged rows in layout order.
 * @param pointerTop - Pointer Y in the list's layout space.
 * @param current    - Current insertion index, or null before the first update.
 * @param hysteresis - Dead band in px around the crossed midpoint.
 * @returns Insertion index in `0..slots.length`.
 */
export function resolveInsertion(
    slots: readonly SlotRect[],
    pointerTop: number,
    current: number | null,
    hysteresis = INSERTION_HYSTERESIS,
): number {
    let next = 0;
    for (const slot of slots) {
        if (pointerTop >= slot.top + slot.height / 2) next += 1;
    }
    if (current === null || hysteresis <= 0 || next === current) return next;
    if (next > current) {
        const crossed = slots[current];
        if (crossed && pointerTop < crossed.top + crossed.height / 2 + hysteresis) return current;
    } else {
        const crossed = slots[next];
        if (crossed && pointerTop > crossed.top + crossed.height / 2 - hysteresis) return current;
    }
    return next;
}

/**
 * Clamps an insertion index to a valid position in the remaining-row list.
 *
 * @param index  - Raw insertion index.
 * @param length - Number of rows without the dragged row.
 * @returns Integer in `0..length`.
 */
export function clampInsertion(index: number, length: number): number {
    if (!Number.isFinite(index) || length <= 0) return 0;
    return Math.max(0, Math.min(length, Math.trunc(index)));
}

/**
 * Computes the auto-scroll step for a pointer distance to a scroll-container edge.
 *
 * @param distanceToEdge - Distance in px; 0 at the edge, negative outside the container.
 * @param edge           - Width of the trigger band in px.
 * @param max            - Step cap in px per frame.
 * @returns Signed magnitude in px per frame (0 outside the band); callers apply the sign.
 */
export function autoScrollSpeed(distanceToEdge: number, edge = AUTO_SCROLL_EDGE, max = AUTO_SCROLL_MAX): number {
    if (!Number.isFinite(distanceToEdge) || edge <= 0 || max <= 0) return 0;
    if (distanceToEdge >= edge) return 0;
    const proximity = Math.max(0, distanceToEdge);
    return Math.max(2, Math.ceil(max * (1 - proximity / edge)));
}

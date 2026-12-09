// ─────────────────────────────────────────────────────────────────────────────
// MARK: Duration chip — shared thumbnail-overlay contract
// ─────────────────────────────────────────────────────────────────────────────
// * The new lockup DOM renders the duration as a badge-shape inside the thumbnail
//   bottom overlay. Three features consume this slot:
//     - auto-sync-badge: clones the native badge icon left of the duration text.
//     - hype-badge: clones the hype-ranking icon left of the duration text.
//     - streamed: inserts a custom antenna icon left of the duration text.
//   Keeping the selectors in ONE module prevents the features from drifting apart
//   when YouTube renames the lockup classes.
//
// * Item host: the closest ancestor that wraps BOTH the thumbnail and the metadata.
//   Grid pages use `ytd-rich-item-renderer`; newer lockup surfaces expose
//   `.ytLockupViewModelHost`. Unknown hosts are a supported no-op (no icon).

/** Duration chip inside the thumbnail bottom overlay (new lockup DOM). */
export const DURATION_CHIP_SELECTOR = "yt-thumbnail-bottom-overlay-view-model badge-shape";
/** Duration text node inside the chip. */
export const DURATION_TEXT_SELECTOR = ".ytBadgeShapeText";
/** Duration text: "15:38" or "1:02:03" (LIVE / other badges deliberately excluded). */
export const DURATION_TEXT_RE = /^\d{1,2}(?::\d{2}){1,2}$/;
/** Item host that contains both the thumbnail and the metadata (lockup DOM + old fallback). */
export const ITEM_HOST_CLOSEST = ".ytLockupViewModelHost, ytd-rich-item-renderer";
/**
 * Fixed size of every icon in the duration chip, in em relative to the duration text.
 *
 * * `1em` is the duration text's own line box — the row already defines the size, so the
 *   chip icons have no dedicated size setting (design-contracts.md).
 */
export const DURATION_CHIP_ICON_SIZE_EM = 1;

/**
 * Resolves the item host that wraps thumbnail + metadata.
 *
 * @param el - Any element inside the item (a badge row or a metadata text).
 * @returns The host element, or null when no known host ancestor exists.
 */
export function getItemHost(el: Element): HTMLElement | null {
    return el.closest(ITEM_HOST_CLOSEST) as HTMLElement | null;
}

/**
 * Finds the duration chip for an element inside an item.
 *
 * @param el - Any element inside the item.
 * @returns The chip `badge-shape` + its `.ytBadgeShapeText` node, or null when the item
 *          has no duration chip (lazy overlay, LIVE, other badge types).
 */
export function getDurationChip(el: Element): { chip: HTMLElement; text: HTMLElement } | null {
    const host = getItemHost(el);
    if (!host) return null;
    for (const chip of host.querySelectorAll<HTMLElement>(DURATION_CHIP_SELECTOR)) {
        const text = chip.querySelector<HTMLElement>(DURATION_TEXT_SELECTOR);
        if (text && DURATION_TEXT_RE.test(text.textContent?.trim() ?? "")) return { chip, text };
    }
    return null;
}

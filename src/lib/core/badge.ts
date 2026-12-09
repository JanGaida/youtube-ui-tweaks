import type { Settings, AutoSyncBadgeSettings } from "./settings";
import log, { SCOPES } from "./log";
import { getDurationChip, getItemHost } from "./duration-chip";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Auto-sync badge — DOM manipulation of the metadata badges
// ─────────────────────────────────────────────────────────────────────────────
// * The badge ("Synchronisiert"/"Auto-synced") sits in its own metadata-row
//   (.ytContentMetadataViewModelMetadataRow). Modes: standard (as-is) | hidden |
//   integrated.
//
// ! Identification is by YT's native sync GLYPH, not by row/badge classes or by the
//   label text:
//   - 2026-08-23: row class `...MetadataRowMetadataRowWrap`, text "Automatisch synchronisiert"
//   - 2026-11-18: row class `...MetadataRowWrap`,            text "Synchronisiert"
//   - Other metadata badges (e.g. "Platz 71 im Hype-Ranking") share the SAME row/badge
//     classes — a class-based selector hid/cloned them too.
//   The icon path is identical in every capture; a changed glyph fails safe (no
//   mutation) instead of touching a foreign badge.
//
// * integrated: NO views-row insertion. The badge row is hidden and the native
//   .ytBadgeShapeIcon is cloned into the thumbnail duration chip
//   (yt-thumbnail-bottom-overlay-view-model > badge-shape), directly BEFORE the
//   duration text (.ytBadgeShapeText). The chip's own icon slot renders it, the
//   clone inherits the chip's currentColor (forced white here) and is sized in
//   em relative to the duration text (fixed 1em — design-contracts.md).
//
// * Restore: badge row visible + cloned icon removed (marker).
//   Marker via attribute data-yt-tweaks-badge-moved (value = mode) + class on clones.

/** Base class of every lockup metadata row — stable across the 2026-11 `…RowWrap` rename. */
const METADATA_ROW_SELECTOR = ".ytContentMetadataViewModelMetadataRow";

/** Wrapper that hosts a single metadata badge (auto-sync, hype ranking, membership, …). */
const BADGE_HOST_SELECTOR = ".ytContentMetadataViewModelBadge";

/** Icon container inside a badge. */
const BADGE_ICON_SELECTOR = ".ytBadgeShapeIcon";

/** Prefix of YT's native "auto-synced" glyph — the only class/label-independent discriminator. */
const AUTO_SYNC_GLYPH_PREFIX = "M19.4.2a1";

/** Matches the auto-sync badge's native icon only (never the cloned copy in the duration chip). */
export const AUTO_SYNC_ICON_SELECTOR = `${BADGE_HOST_SELECTOR} ${BADGE_ICON_SELECTOR} svg path[d^="${AUTO_SYNC_GLYPH_PREFIX}"]`;

/** Metadata-badge row holding the auto-sync badge per grid item. */
const BADGE_ROW_SELECTOR = METADATA_ROW_SELECTOR;

const TWEAKS_MARKER_ATTR = "data-yt-tweaks-badge-moved";
// * Class on the inserted icon clone — for restore.
const TWEAKS_CLONE_CLASS = "yt-tweaks-badge-clone";

// * Clone the original .ytBadgeShapeIcon (div+svg) — 1:1 YT structure, inherits the
//   chip's fill/color. The clone keeps the native icon path; CSS forces white.
function cloneIconNode(badgeRow: Element): HTMLElement | null {
    const icon = badgeRow.querySelector(AUTO_SYNC_ICON_SELECTOR)?.closest(BADGE_ICON_SELECTOR);
    if (!icon) return null;
    const clone = icon.cloneNode(true) as HTMLElement;
    clone.classList.add(TWEAKS_CLONE_CLASS);
    clone.setAttribute("aria-hidden", "true");
    return clone;
}

/**
 * Whether an integrated marker still has its clone in the item.
 *
 * ! YouTube may re-render the thumbnail chip independently of the metadata row. Without
 *   this check, the row stays hidden while the icon silently disappears forever.
 */
function hasLiveClone(badgeRow: Element): boolean {
    const host = getItemHost(badgeRow);
    if (!host) return true;
    return host.querySelector(`.${TWEAKS_CLONE_CLASS}`) !== null;
}

function processBadgeItem(badgeRow: HTMLElement, cfg: AutoSyncBadgeSettings): void {
    const marker = badgeRow.getAttribute(TWEAKS_MARKER_ATTR);
    if (marker === "hidden") return;
    if (marker === "integrated") {
        if (hasLiveClone(badgeRow)) return;
        // * Stale marker (chip re-rendered): clear and reprocess.
        badgeRow.removeAttribute(TWEAKS_MARKER_ATTR);
        badgeRow.style.removeProperty("display");
    } else if (marker !== null) {
        badgeRow.removeAttribute(TWEAKS_MARKER_ATTR);
        badgeRow.style.removeProperty("display");
    }

    // * standard: nothing.
    if (cfg.mode === "standard") return;

    // * hidden: inline display:none !important at the element level — beats any
    //   stylesheet (YT's block + metaAlign block, both !important with the same
    //   specificity → stylesheet collision). Inline !important = highest priority.
    if (cfg.mode === "hidden") {
        badgeRow.style.setProperty("display", "none", "important");
        badgeRow.setAttribute(TWEAKS_MARKER_ATTR, "hidden");
        return;
    }

    // * integrated — resolve every part BEFORE hiding the row.
    const duration = getDurationChip(badgeRow);
    const iconNode = cloneIconNode(badgeRow);
    if (!duration || !iconNode) {
        // * Failure path (duration chip not rendered yet / no duration e.g. LIVE): do NOT
        //   hide the row and do NOT set the marker. Leaving the row untouched lets the next
        //   observer pass retry the whole move.
        badgeRow.style.removeProperty("display");
        log.debug(SCOPES.BADGE, "skip icon-move — missing part (will retry on next pass)", {
            duration: duration ? "ok" : "missing",
            icon: iconNode ? "ok" : "missing",
        });
        return;
    }

    badgeRow.style.setProperty("display", "none", "important");
    // * Icon slot: before the duration text → same chip, directly left of the duration.
    duration.chip.insertBefore(iconNode, duration.text);
    badgeRow.setAttribute(TWEAKS_MARKER_ATTR, "integrated");
}

/**
 * Collects the metadata rows that actually host the auto-sync badge.
 *
 * Resolves each native sync glyph up to its row, so a row with a different badge (hype
 * ranking, membership, …) is never returned even though it shares the row/badge classes.
 * The cloned copy in the duration chip is excluded by the `.ytContentMetadataViewModelBadge`
 * scope.
 *
 * @returns Unique badge rows, in document order.
 */
function autoSyncBadgeRows(): HTMLElement[] {
    const rows = new Set<HTMLElement>();
    document.querySelectorAll<Element>(AUTO_SYNC_ICON_SELECTOR).forEach((glyph) => {
        const row = glyph.closest<HTMLElement>(BADGE_ROW_SELECTOR);
        if (row) rows.add(row);
    });
    return [...rows];
}

/**
 * Processes all auto-sync badge rows in the document per the current settings.
 *
 * Idempotent per row via the marker attribute. `mode: "standard"` is the off state
 * (design-contracts.md).
 *
 * @param settings - The current settings.
 */
export function processAutoSyncBadge(settings: Settings): void {
    const cfg = settings.autoSyncBadge;
    // ! standard (off state) must bail BEFORE the full-document glyph scan — the scan costs
    //   a querySelectorAll with a path-prefix match on every observer pass.
    if (cfg.mode === "standard") return;
    autoSyncBadgeRows().forEach((row) => {
        processBadgeItem(row, cfg);
    });
}

/** Restores all processed badge rows to visible and removes the cloned icon node. */
export function restoreAutoSyncBadge(): void {
    // * badge rows visible + marker removed.
    // * removeProperty is necessary (display:none !important was set via setProperty important;
    //   style.display="" only removes non-important inline styles, not !important).
    document.querySelectorAll<HTMLElement>(`[${TWEAKS_MARKER_ATTR}]`).forEach((row) => {
        row.style.removeProperty("display");
        row.removeAttribute(TWEAKS_MARKER_ATTR);
    });
    // * remove all clones.
    document.querySelectorAll<HTMLElement>(`.${TWEAKS_CLONE_CLASS}`).forEach((el) => {
        el.remove();
    });
}

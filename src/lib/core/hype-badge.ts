import type { Settings, HypeBadgeSettings } from "./settings";
import log, { SCOPES } from "./log";
import { getDurationChip, getItemHost, DURATION_CHIP_ICON_SIZE_EM } from "./duration-chip";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Hype-ranking badge — DOM manipulation of the metadata badges
// ─────────────────────────────────────────────────────────────────────────────
// * The badge ("Platz N im Hype-Ranking" / "Ranked #N for hype") sits in its own
//   metadata row (.ytContentMetadataViewModelMetadataRow). Modes: standard (as-is) |
//   hidden | integrated.
//
// ! Identification is by YT's native hype GLYPH, not by row/badge classes or by the
//   label text (the classes are shared with every other metadata badge, the label is
//   localized). Two glyphs are verified today:
//   - `M5.435 1.41…`  — 12x12 star  (captures 2026-08: channel grid, member-only badge)
//   - `M10.373 1.52…` — 24x24 sparkle (live DOM 2026-11-18)
//   A new glyph fails safe (no mutation) instead of touching a foreign badge. Add the
//   verified prefix to HYPE_GLYPH_PREFIXES when a new capture shows one.
//
// * integrated: the badge row is hidden and the native .ytBadgeShapeIcon is cloned into
//   the thumbnail duration chip (yt-thumbnail-bottom-overlay-view-model > badge-shape),
//   directly BEFORE the duration text (.ytBadgeShapeText). The chip is natively flex, so
//   the in-flow clone grows the pill to the LEFT while the duration text keeps its exact
//   x/y (same contract as the auto-sync badge).
//
// ! Deliberate duplicate of badge.ts (auto-sync). The two features identify DIFFERENT
//   glyphs but share the move/retry/marker mechanics — keep them in sync; a shared
//   factory is recorded as a follow-up in design-contracts.md.
//
// * Restore: badge row visible + cloned icon removed (marker).
//   Marker via attribute data-yt-tweaks-hype-moved (value = mode) + class on clones.

/** Base class of every lockup metadata row — stable across the 2026-11 `…RowWrap` rename. */
const METADATA_ROW_SELECTOR = ".ytContentMetadataViewModelMetadataRow";

/** Wrapper that hosts a single metadata badge (hype ranking, auto-sync, membership, …). */
const BADGE_HOST_SELECTOR = ".ytContentMetadataViewModelBadge";

/** Icon container inside a badge. */
const BADGE_ICON_SELECTOR = ".ytBadgeShapeIcon";

/** Marker attribute on a processed row (value = mode) — the only restore/retry anchor. */
export const HYPE_MARKER_ATTR = "data-yt-tweaks-hype-moved";

/** Class on the icon clone inside the duration chip (restore + idempotency target). */
export const HYPE_ICON_CLASS = "yt-tweaks-hype-icon";

/** Verified prefixes of YT's native hype-ranking glyph (12px star, 24px sparkle). */
export const HYPE_GLYPH_PREFIXES = ["M5.435 1.41", "M10.373 1.52"] as const;

/**
 * Matches the hype badge's native icon only (never the cloned copy in the duration chip).
 *
 * * The `.ytContentMetadataViewModelBadge` scope excludes the chip clone, which has no
 *   badge host ancestor.
 */
export const HYPE_ICON_SELECTOR = HYPE_GLYPH_PREFIXES.map(
    (prefix) => `${BADGE_HOST_SELECTOR} ${BADGE_ICON_SELECTOR} svg path[d^="${prefix}"]`,
).join(", ");

/**
 * Normalizes a settings slice (junk imports must not break the pass).
 *
 * @param slice - The raw `hypeBadge` settings slice.
 * @returns A valid HypeBadgeSettings (unknown mode → standard; standard is the off state).
 */
export function normalizeHypeBadgeSettings(slice: unknown): HypeBadgeSettings {
    const s = (slice && typeof slice === "object" ? slice : {}) as Partial<HypeBadgeSettings>;
    const mode = s.mode === "hidden" || s.mode === "integrated" || s.mode === "standard" ? s.mode : "standard";
    return { mode };
}

/**
 * Clones the native hype icon box out of the badge row.
 *
 * * 1:1 YT structure (`.ytBadgeShapeIcon` + inner span/div + svg) — the clone keeps
 *   whichever glyph YouTube renders, so a new glyph needs no code change here. The
 *   white fill and the text-relative em size come from `hypeBadgeCss`.
 *
 * @param badgeRow - The metadata row that hosts the hype badge.
 * @returns The prepared clone, or null when the row has no hype icon.
 */
function cloneIconNode(badgeRow: Element): HTMLElement | null {
    const icon = badgeRow.querySelector(HYPE_ICON_SELECTOR)?.closest(BADGE_ICON_SELECTOR);
    if (!icon) return null;
    const clone = icon.cloneNode(true) as HTMLElement;
    clone.classList.add(HYPE_ICON_CLASS);
    clone.setAttribute("aria-hidden", "true");
    return clone;
}

/**
 * Whether an integrated marker still has its icon clone in the item.
 *
 * ! YouTube may re-render the thumbnail chip independently of the metadata row. Without
 *   this check, the row stays hidden while the icon silently disappears forever.
 *
 * @param badgeRow - The marked metadata row.
 * @returns True when the item still contains the clone (or has no known host).
 */
function hasLiveIcon(badgeRow: Element): boolean {
    const host = getItemHost(badgeRow);
    if (!host) return true;
    return host.querySelector(`.${HYPE_ICON_CLASS}`) !== null;
}

/**
 * Applies one mode to one hype badge row (idempotent via the marker attribute).
 *
 * @param badgeRow - The metadata row that hosts the hype badge.
 * @param cfg      - The normalized hype-badge settings.
 */
function processBadgeItem(badgeRow: HTMLElement, cfg: HypeBadgeSettings): void {
    const marker = badgeRow.getAttribute(HYPE_MARKER_ATTR);
    if (marker === "hidden") return;
    if (marker === "integrated") {
        if (hasLiveIcon(badgeRow)) return;
        // * Stale marker (chip re-rendered): clear and reprocess.
        badgeRow.removeAttribute(HYPE_MARKER_ATTR);
        badgeRow.style.removeProperty("display");
    } else if (marker !== null) {
        badgeRow.removeAttribute(HYPE_MARKER_ATTR);
        badgeRow.style.removeProperty("display");
    }

    // * standard: nothing.
    if (cfg.mode === "standard") return;

    // * hidden: inline display:none !important at the element level — beats any
    //   stylesheet (YT's block + metaAlign block, both !important with the same
    //   specificity → stylesheet collision). Inline !important = highest priority.
    if (cfg.mode === "hidden") {
        badgeRow.style.setProperty("display", "none", "important");
        badgeRow.setAttribute(HYPE_MARKER_ATTR, "hidden");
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
        log.debug(SCOPES.BADGE, "skip hype icon-move — missing part (will retry on next pass)", {
            duration: duration ? "ok" : "missing",
            icon: iconNode ? "ok" : "missing",
        });
        return;
    }

    badgeRow.style.setProperty("display", "none", "important");
    // * Icon slot: before the duration text → same chip, directly left of the duration.
    duration.chip.insertBefore(iconNode, duration.text);
    badgeRow.setAttribute(HYPE_MARKER_ATTR, "integrated");
}

/**
 * Collects the metadata rows that actually host the hype-ranking badge.
 *
 * Resolves each native hype glyph up to its row, so a row with a different badge
 * (auto-sync, membership, …) is never returned even though it shares the row/badge
 * classes.
 *
 * @returns Unique badge rows, in document order.
 */
function hypeBadgeRows(): HTMLElement[] {
    const rows = new Set<HTMLElement>();
    document.querySelectorAll<Element>(HYPE_ICON_SELECTOR).forEach((glyph) => {
        const row = glyph.closest<HTMLElement>(METADATA_ROW_SELECTOR);
        if (row) rows.add(row);
    });
    return [...rows];
}

/**
 * Processes all hype-ranking badge rows in the document per the current settings.
 *
 * Idempotent per row via the marker attribute. `mode: "standard"` is the off state
 * (design-contracts.md).
 *
 * @param settings - The current settings.
 */
export function processHypeBadge(settings: Settings): void {
    const cfg = normalizeHypeBadgeSettings(settings.hypeBadge);
    // ! standard (the off state AND the default) must bail BEFORE the full-document glyph
    //   scan — otherwise every observer pass pays a glyph querySelectorAll for nothing.
    if (cfg.mode === "standard") return;
    hypeBadgeRows().forEach((row) => {
        processBadgeItem(row, cfg);
    });
}

/** Restores all processed hype badge rows to visible and removes the cloned icon node. */
export function restoreHypeBadge(): void {
    // * badge rows visible + marker removed.
    // * removeProperty is necessary (display:none !important was set via setProperty important;
    //   style.display="" only removes non-important inline styles, not !important).
    document.querySelectorAll<HTMLElement>(`[${HYPE_MARKER_ATTR}]`).forEach((row) => {
        row.style.removeProperty("display");
        row.removeAttribute(HYPE_MARKER_ATTR);
    });
    // * remove all clones.
    document.querySelectorAll<HTMLElement>(`.${HYPE_ICON_CLASS}`).forEach((el) => {
        el.remove();
    });
}

/**
 * Builds the integrated-mode CSS (chip gap + white icon + fixed 1em size).
 *
 * ! The size is forced on the clone root AND on the inner box `div`: YT renders that box
 *   with an inline `width/height` in px (12px star, 24px sparkle), so sizing only the
 *   wrapper leaves the icon at its native size. The size follows the duration text's own
 *   line box; there is no size setting (design-contracts.md).
 *
 * @param slice - The hypeBadge settings slice.
 * @returns CSS rule strings (empty for standard/hidden).
 */
export function hypeBadgeCss(slice: unknown): string[] {
    const cfg = normalizeHypeBadgeSettings(slice);
    if (cfg.mode !== "integrated") return [];
    const size = `${DURATION_CHIP_ICON_SIZE_EM}em`;
    return [
        `yt-thumbnail-bottom-overlay-view-model badge-shape:has(> .${HYPE_ICON_CLASS}) { gap: 4px !important; }`,
        `.${HYPE_ICON_CLASS} { margin: 0 !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; flex-shrink: 0 !important; width: ${size} !important; height: ${size} !important; color: #fff !important; }`,
        `.${HYPE_ICON_CLASS} div { width: ${size} !important; height: ${size} !important; }`,
        `.${HYPE_ICON_CLASS} svg { fill: #fff !important; }`,
    ];
}

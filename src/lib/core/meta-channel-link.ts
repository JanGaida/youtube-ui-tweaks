import log, { isDebugEnabled, SCOPES } from "./log";
import type { Settings } from "./settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: meta-channel-link — metadata row as a channel link (DOM pass + delegation)
// ─────────────────────────────────────────────────────────────────────────────
// * Turns the lockup metadata row (`channel – views – date`) into a channel link:
//
//   ┌ hover ──────────────────────────────────────────────────────────────────┐
//   │ ONLY the metadata text color changes: secondary → primary.              │
//   │ No background, no border, no underline.                                 │
//   └─────────────────────────────────────────────────────────────────────────┘
//   ┌ click ──────────────────────────────────────────────────────────────────┐
//   │ linked row → FIRST channel · linked name → THAT channel                 │
//   │ collab row → native collab menu via the avatar stack                   │
//   └─────────────────────────────────────────────────────────────────────────┘
//
// * Channel candidates are structural: every `.ytContentMetadataViewModelMetadataText`
//   BEFORE the first `.ytContentMetadataViewModelLeadingIcon`. The leading icon separates
//   channel names from views/date, so no text heuristics or locale strings are needed.
//
// * A row with channel candidates is always marked for hover (the extended hover box).
//   Click targets are layered on top: a real channel anchor (`/@…`, `/channel/…`, `/c/…`,
//   `/user/…`) navigates directly; without an anchor, a `yt-avatar-stack-view-model[role="button"]`
//   in the lockup opens the native collab menu; without either, the click is consumed
//   (no navigation, no video open). Badge rows stay untouched.
//
// ! Live collab rows (2026-11-17): the channel names are plain text — no `<a>` at all. The
//   avatar stack is the ONLY native source of channel destinations. We never synthesize
//   handles or search URLs (design-contracts.md).
//
// * Hover is pure CSS on the metadata row (no marker dependency). Marker attributes
//   (ADR 0001) drive the click targets only; restore removes every marker + listener.

/** Marker on a metadata row that is interactive (linked or collab). */
export const ROW_MARKER = "data-yt-tweaks-meta-channel-row";

/** Marker on every channel-name candidate inside a qualified row. */
export const CHANNEL_MARKER = "data-yt-tweaks-meta-channel";

/** Marker on a candidate that contains a navigable channel anchor. */
export const CHANNEL_LINK_MARKER = "data-yt-tweaks-meta-channel-link";

/** Marker on a collab row whose click opens the native avatar-stack menu. */
export const COLLAB_MARKER = "data-yt-tweaks-meta-channel-collab";

/** Lockup metadata row (same scope as meta-split / text-shorten). */
const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";

/** Metadata text element (channel names, views, date). */
const TEXT_SELECTOR = ".ytContentMetadataViewModelMetadataText";

/** Structural divider between channel names and views/date. */
const LEADING_ICON_SELECTOR = ".ytContentMetadataViewModelLeadingIcon";

/** Badge rows (members-only etc.) are never channel rows. */
const BADGE_SELECTOR = ".ytContentMetadataViewModelBadge";

/** Lockup host that contains the metadata row and the avatar stack. */
const LOCKUP_SELECTOR =
    "yt-lockup-metadata-view-model, .ytLockupMetadataViewModelHost, yt-lockup-view-model, .ytLockupViewModelHost";

/** Item root fallback for surfaces where the avatar lives outside the metadata host. */
const ITEM_SELECTOR = "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer";

/** Collab avatar stack — native entry point for the multi-channel menu. */
const AVATAR_STACK_SELECTOR = ".ytLockupMetadataViewModelAvatar yt-avatar-stack-view-model[role='button']";

/** Channel URL paths YouTube uses for channel pages. */
const CHANNEL_PATH_RE = /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/;

/** True while the delegated click listener is installed. */
let installed = false;

/** Re-entrancy guard: `anchor.click()` dispatches a click that hits the capture listener again. */
let navigating = false;

/**
 * Reports whether a href points at a YouTube channel page.
 *
 * Accepts same-host relative links (live DOM) and absolute youtube.com links (fixtures);
 * rejects external hosts and every non-channel path.
 *
 * @param href - Raw href attribute.
 * @returns True for a channel-page destination.
 */
export function isChannelHref(href: string): boolean {
    try {
        const url = new URL(href, location.href);
        const sameHost = url.hostname === location.hostname;
        const youTubeHost = /(^|\.)youtube\.com$/.test(url.hostname);
        if (!sameHost && !youTubeHost) return false;
        return CHANNEL_PATH_RE.test(url.pathname);
    } catch {
        return false;
    }
}

/**
 * Finds the first channel anchor inside an element (or the element itself).
 *
 * @param el - Candidate element.
 * @returns The channel anchor, or null when the element has none.
 */
export function channelAnchorIn(el: Element): HTMLAnchorElement | null {
    if (el.matches("a[href]") && isChannelHref(el.getAttribute("href") ?? "")) {
        return el as HTMLAnchorElement;
    }
    for (const anchor of el.querySelectorAll<HTMLAnchorElement>("a[href]")) {
        if (isChannelHref(anchor.getAttribute("href") ?? "")) return anchor;
    }
    return null;
}

/**
 * Returns the channel-name candidates of a row (texts before the leading icon).
 *
 * Without a leading icon the whole row is treated as candidates.
 *
 * @param row - The metadata row.
 * @returns Candidate text elements in document order.
 */
function channelCandidates(row: HTMLElement): HTMLElement[] {
    const texts = Array.from(row.querySelectorAll<HTMLElement>(TEXT_SELECTOR));
    const leading = row.querySelector<HTMLElement>(LEADING_ICON_SELECTOR);
    if (!leading) return texts;
    return texts.filter((text) => (leading.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_PRECEDING) !== 0);
}

/** Removes the channel markers from a single row. */
function clearRowMarkers(row: HTMLElement): void {
    row.querySelectorAll(`[${CHANNEL_MARKER}], [${CHANNEL_LINK_MARKER}]`).forEach((el) => {
        el.removeAttribute(CHANNEL_MARKER);
        el.removeAttribute(CHANNEL_LINK_MARKER);
    });
    row.removeAttribute(ROW_MARKER);
    row.removeAttribute(COLLAB_MARKER);
}

/**
 * Finds the native collab avatar stack of a row's lockup.
 *
 * Tries the metadata host first, then the item root — live surfaces differ in where the
 * avatar sits relative to `yt-lockup-metadata-view-model`.
 *
 * @param row - The metadata row.
 * @returns The avatar-stack button, or null when none is present.
 */
function collabStackFor(row: HTMLElement): HTMLElement | null {
    const lockup = row.closest<HTMLElement>(LOCKUP_SELECTOR);
    const stack = lockup?.querySelector<HTMLElement>(AVATAR_STACK_SELECTOR);
    if (stack) return stack;
    const item = row.closest<HTMLElement>(ITEM_SELECTOR);
    return item?.querySelector<HTMLElement>(AVATAR_STACK_SELECTOR) ?? null;
}

/**
 * Marks qualifying metadata rows and their channel candidates.
 *
 * Every row with channel-name candidates is marked for hover (the extended hover box).
 * Click targets are layered on top:
 * - linked: at least one candidate contains a channel anchor → direct navigation,
 * - collab: no channel anchor but the lockup has a collab avatar stack → native menu.
 * Rows with neither still hover; their click is consumed without navigation.
 *
 * Idempotent per row: a complete marker set is left alone, an incomplete/stale set is
 * rebuilt (Polymer re-renders replace the text nodes, not necessarily the row host).
 *
 * @param root - Document or subtree to scan (defaults to the whole document).
 */
export function markMetaChannelRows(root: ParentNode = document): void {
    for (const row of root.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
        if (row.querySelector(BADGE_SELECTOR)) {
            clearRowMarkers(row);
            continue;
        }

        const candidates = channelCandidates(row);
        if (candidates.length === 0) {
            clearRowMarkers(row);
            continue;
        }

        // * Resolve every candidate's channel anchor ONCE per pass (querySelectorAll + URL
        //   parsing is the expensive part; the completeness check and the marker set used to
        //   repeat it up to 3x per candidate).
        const anchors = candidates.map((candidate) => channelAnchorIn(candidate));
        const linkedCount = anchors.reduce((n, anchor) => (anchor !== null ? n + 1 : n), 0);
        const stack = linkedCount === 0 ? collabStackFor(row) : null;
        const isCollab = stack !== null;

        const complete =
            row.hasAttribute(ROW_MARKER) &&
            candidates.every((candidate) => candidate.hasAttribute(CHANNEL_MARKER)) &&
            row.hasAttribute(COLLAB_MARKER) === isCollab &&
            candidates.every((candidate, i) => candidate.hasAttribute(CHANNEL_LINK_MARKER) === (anchors[i] !== null));
        if (complete) continue;

        clearRowMarkers(row);
        row.setAttribute(ROW_MARKER, "1");
        if (isCollab) row.setAttribute(COLLAB_MARKER, "1");
        candidates.forEach((candidate, i) => {
            candidate.setAttribute(CHANNEL_MARKER, "1");
            if (anchors[i] !== null) candidate.setAttribute(CHANNEL_LINK_MARKER, "1");
        });
    }
}

/**
 * Delegated capture click: resolves the channel target of a marked row.
 *
 * Modifier clicks, active text selections and real interactive descendants keep their
 * native behavior. All other clicks inside a marked row are consumed; a navigable target
 * clicks its anchor (SPA navigation), a collab row opens the native avatar-stack menu.
 *
 * @param event - The click event.
 */
function onClick(event: MouseEvent): void {
    if (navigating || event.defaultPrevented) return;
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    const target = event.target;
    if (!(target instanceof Element)) return;

    const row = target.closest<HTMLElement>(ROW_SELECTOR);
    if (!row || !row.hasAttribute(ROW_MARKER)) return;

    // * Real links/buttons win: the channel anchor itself, the menu button, etc.
    if (target.closest("a[href], button, [role='button']")) return;

    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    // * Collab row: the avatar stack is the only native channel destination.
    if (row.hasAttribute(COLLAB_MARKER)) {
        event.preventDefault();
        event.stopPropagation();
        const stack = collabStackFor(row);
        if (stack) {
            navigating = true;
            try {
                stack.click();
            } finally {
                navigating = false;
            }
            if (isDebugEnabled()) {
                log.debug(SCOPES.META_CHANNEL, "collab menu opened");
            }
        }
        return;
    }

    const clicked = target.closest<HTMLElement>(`[${CHANNEL_MARKER}]`);
    const candidate =
        (clicked && row.contains(clicked) ? clicked : null) ??
        row.querySelector<HTMLElement>(`[${CHANNEL_LINK_MARKER}]`) ??
        row.querySelector<HTMLElement>(`[${CHANNEL_MARKER}]`);
    if (!candidate) return;

    event.preventDefault();
    event.stopPropagation();

    const anchor = channelAnchorIn(candidate);
    if (!anchor) {
        if (isDebugEnabled()) {
            log.debug(SCOPES.META_CHANNEL, "plain channel name — no navigation");
        }
        return;
    }

    navigating = true;
    try {
        anchor.click();
    } finally {
        navigating = false;
    }
}

/** Installs the document-level capture listener once. */
export function installMetaChannelLink(): void {
    if (installed) return;
    document.addEventListener("click", onClick, true);
    installed = true;
}

/** Removes the listener and every channel marker (live-apply / kill-switch restore). */
export function restoreMetaChannelLink(): void {
    if (installed) {
        document.removeEventListener("click", onClick, true);
        installed = false;
    }
    navigating = false;
    document.querySelectorAll(`[${ROW_MARKER}]`).forEach((el) => el.removeAttribute(ROW_MARKER));
    document.querySelectorAll(`[${CHANNEL_MARKER}]`).forEach((el) => el.removeAttribute(CHANNEL_MARKER));
    document.querySelectorAll(`[${CHANNEL_LINK_MARKER}]`).forEach((el) => el.removeAttribute(CHANNEL_LINK_MARKER));
    document.querySelectorAll(`[${COLLAB_MARKER}]`).forEach((el) => el.removeAttribute(COLLAB_MARKER));
}

/**
 * Runs the marker pass and installs the listener for the current settings.
 *
 * @param settings - The current settings.
 */
export function runMetaChannelLink(settings: Settings): void {
    if (!settings.metaChannelLink.enabled) {
        if (installed) restoreMetaChannelLink();
        return;
    }
    markMetaChannelRows();
    installMetaChannelLink();
}

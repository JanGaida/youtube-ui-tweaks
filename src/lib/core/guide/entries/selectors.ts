import { GUIDE_GROUPS } from "../../features/guide-groups";
import { detectEntryKey, isExcludedEntry } from "./keys";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide entry/group selectors — CSS mirror of the key detection
// ─────────────────────────────────────────────────────────────────────────────
// * Hiding is pure CSS: a re-render, SPA navigation or a settings change can never leave a
//   stale "hidden" element behind, because no hidden state lives in JS.
//
// ! Keep in sync with ./keys.ts (same hostname/path/title/parent strategies).
//   Shorts has no href → title selector is locale-dependent (de/en only).

/** Anchor selector per entry key (`myChannel` is context-scoped, see ENTRY_SCOPED). */
const ENTRY_ANCHOR: Record<string, string> = {
    home: 'a[href="/"], a[href="https://www.youtube.com/"]',
    shorts: 'a[title="Shorts"]',
    subscriptions: 'a[href^="/feed/subscriptions"]',
    myYouTube: 'a[href^="/feed/you"]',
    history: 'a[href^="/feed/history"]',
    playlists: 'a[href^="/feed/playlists"]',
    watchLater: 'a[href*="list=WL"]',
    likedVideos: 'a[href*="list=LL"]',
    myVideos: 'a[href*="studio.youtube.com"]',
    downloads: 'a[href^="/feed/downloads"]',
    ytPremium: 'a[href^="/premium"]',
    ytMusic: 'a[href*="music.youtube.com"]',
    ytKids: 'a[href*="youtubekids.com"]',
    ytLabs: 'a[href^="/labs"]',
    music: 'a[href^="/channel/UC-9-kyTW8ZkZkZNDHQJ6FgpwQ"]',
    moviesShows: 'a[href^="/feed/storefront"]',
    live: 'a[href^="/channel/UC4R8DWoMoI7CAwX8_LjQHig"]',
    reportHistory: 'a[href^="/reporthistory"]',
};

/**
 * Entries that need a wrapper because their anchor is only unique in context.
 *
 * * `myChannel` is the /@user entry under the "Mein YouTube" (/feed/you) section — a bare
 *   `a[href^="/@"]` rule would hide channel entries elsewhere in the guide.
 */
const ENTRY_SCOPED: Record<string, (inner: string) => string> = {
    myChannel: (inner) => `ytd-guide-section-renderer:has(a[href="/feed/you"]) ytd-guide-entry-renderer:has(${inner})`,
};

/**
 * Returns the anchor selector for an entry key.
 *
 * @param key - The entry key.
 * @returns The selector, or null for an unknown key.
 */
export function entryAnchorSelector(key: string): string | null {
    return ENTRY_ANCHOR[key] ?? null;
}

/**
 * Returns the full hide rule for one entry.
 *
 * @param key - The entry key.
 * @returns A CSS rule string, or null for an unknown key.
 */
export function entryHideRule(key: string): string | null {
    if (key === "myChannel") {
        return `${ENTRY_SCOPED.myChannel('a[href^="/@"]')} { display: none !important; }`;
    }
    const anchor = entryAnchorSelector(key);
    if (!anchor) return null;
    return `ytd-guide-entry-renderer:has(${anchor}) { display: none !important; }`;
}

/**
 * Returns the full hide rule for one group (a whole ytd-guide-section-renderer).
 *
 * @param groupId - The group id (see GUIDE_GROUPS).
 * @returns A CSS rule string, or null for an unknown group.
 */
export function groupHideRule(groupId: string): string | null {
    const group = GUIDE_GROUPS.find((g) => g.id === groupId);
    if (!group) return null;
    const anchor = entryAnchorSelector(group.signatureEntry);
    if (!anchor) return null;
    return `ytd-guide-section-renderer:has(${anchor}) { display: none !important; }`;
}

/**
 * Detects the group id of a rendered section (pure — no marker attribute).
 *
 * @param section - The ytd-guide-section-renderer element.
 * @returns The group id, or null.
 */
export function detectGroupId(section: HTMLElement): string | null {
    const keys = new Set<string>();
    for (const el of Array.from(section.querySelectorAll<HTMLElement>("ytd-guide-entry-renderer"))) {
        if (isExcludedEntry(el)) continue;
        const key = detectEntryKey(el);
        if (key) keys.add(key);
    }
    for (const group of GUIDE_GROUPS) {
        if (keys.has(group.signatureEntry)) return group.id;
    }
    return null;
}

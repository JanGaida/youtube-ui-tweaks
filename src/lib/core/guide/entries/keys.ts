// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide entries — key detection (no DOM mutation)
// ─────────────────────────────────────────────────────────────────────────────
// * Detection is shared by the CSS selector map, the reorder pass and the settings GUI.
//   Strategies (in order): hostname → path → title → parent-section.
//
// * Selectors verified against the captured guide DOM (guide-full scene):
//   - Entry: ytd-guide-entry-renderer, link: a.yt-simple-endpoint
//   - Shorts has NO href — title fallback only (locale-dependent: de/en).
//   - myChannel is a /@user link under the /feed/you collapsible section.
//
// ! The CSS selector map in ./selectors.ts mirrors these strategies. If a strategy changes,
//   both files must change together — that is the one remaining coupling.

const ENTRY_SEL = "ytd-guide-entry-renderer";

/** Entries that are not nav entries (expand/collapse buttons). */
const EXCLUDE_IDS = new Set(["expander-item", "collapser-item"]);

// ── Shared selector literals (CSS emitter + DOM reconcile must never drift apart) ──────────
/** The live masthead hamburger — the drawer header carries a second `#guide-button`. */
export const GUIDE_BUTTON_SELECTOR = "ytd-masthead #guide-button";
/** Same target, scoped through `ytd-app` where drawer clones must not match. */
export const GUIDE_BUTTON_SCOPED_SELECTOR = "ytd-app > ytd-masthead #guide-button";
/** Expander/collapser entry renderers YouTube injects into the drawer. */
export const EXPANDER_ENTRY_SELECTOR = "ytd-guide-entry-renderer#expander-item";
export const COLLAPSER_ENTRY_SELECTOR = "ytd-guide-entry-renderer#collapser-item";

/** Known guide entry keys with their YT paths (exact or prefix). */
const GUIDE_ENTRY_PATHS: Record<string, string> = {
    home: "/",
    subscriptions: "/feed/subscriptions",
    myYouTube: "/feed/you",
    history: "/feed/history",
    playlists: "/feed/playlists",
    watchLater: "/playlist?list=WL",
    likedVideos: "/playlist?list=LL",
    downloads: "/feed/downloads",
    ytPremium: "/premium",
    ytLabs: "/labs",
    music: "/channel/UC-9-kyTW8ZkZkZNDHQJ6FgpwQ",
    moviesShows: "/feed/storefront",
    live: "/channel/UC4R8DWoMoI7CAwX8_LjQHig",
    reportHistory: "/reporthistory",
};

/** External hostnames → entry key. */
const GUIDE_ENTRY_HOSTNAMES: Record<string, string> = {
    "studio.youtube.com": "myVideos",
    "music.youtube.com": "ytMusic",
    "www.youtubekids.com": "ytKids",
};

/**
 * Title attribute → entry key (entries without a usable href).
 *
 * ! YT-localized — only de/en are reliable. Paths stay the primary strategy.
 */
const GUIDE_ENTRY_TITLES: Record<string, string> = {
    Shorts: "shorts",
    Musik: "music",
    "Filme & Shows": "moviesShows",
    "Films & Shows": "moviesShows",
    Live: "live",
};

/** All known entry keys (GUI rendering, drag-and-drop, validation). */
export const GUIDE_ENTRY_KEYS: string[] = [
    "home",
    "shorts",
    "subscriptions",
    "myYouTube",
    "myChannel",
    "history",
    "playlists",
    "watchLater",
    "likedVideos",
    "myVideos",
    "downloads",
    "ytPremium",
    "ytMusic",
    "ytKids",
    "ytLabs",
    "music",
    "moviesShows",
    "live",
    "reportHistory",
];

/**
 * Detects the entry key from href, title, and parent section.
 *
 * @param el - The ytd-guide-entry-renderer element.
 * @returns The entry key, or null if no match.
 */
export function detectEntryKey(el: HTMLElement): string | null {
    const link = el.querySelector<HTMLAnchorElement>("a.yt-simple-endpoint, a[href]");

    if (link?.href) {
        try {
            const url = new URL(link.href, "https://www.youtube.com");
            const hostname = url.hostname;
            if (GUIDE_ENTRY_HOSTNAMES[hostname]) return GUIDE_ENTRY_HOSTNAMES[hostname];

            const path = url.pathname + url.search;
            for (const [key, pattern] of Object.entries(GUIDE_ENTRY_PATHS)) {
                if (pattern === "/") {
                    if (path === "/") return key;
                    continue;
                }
                if (path === pattern || path.startsWith(pattern)) return key;
            }
        } catch {
            // * Invalid href — fall through to the title/parent strategies.
        }
    }

    const title = link?.getAttribute("title") ?? el.getAttribute("title");
    if (title && GUIDE_ENTRY_TITLES[title]) return GUIDE_ENTRY_TITLES[title];

    const parentSection = el.closest("ytd-guide-collapsible-section-entry-renderer");
    if (parentSection) {
        const headerLink = parentSection.querySelector<HTMLAnchorElement>("#header-entry a.yt-simple-endpoint");
        if (headerLink?.href) {
            try {
                const headerUrl = new URL(headerLink.href, "https://www.youtube.com");
                if (headerUrl.pathname === "/feed/you" && link?.href) {
                    const url = new URL(link.href, "https://www.youtube.com");
                    if (url.pathname.startsWith("/@")) return "myChannel";
                }
            } catch {
                // * Ignore.
            }
        }
    }

    return null;
}

/**
 * Checks whether an entry must be excluded (expand/collapse buttons).
 *
 * @param el - The ytd-guide-entry-renderer element.
 * @returns True if the entry should be excluded.
 */
export function isExcludedEntry(el: HTMLElement): boolean {
    const id = el.id;
    if (id && EXCLUDE_IDS.has(id)) return true;
    if (el.getAttribute("role") === "button") return true;
    return false;
}

/**
 * Finds the reorder container (parent of the movable unit) for an entry.
 *
 * * The movable unit is the entry itself or its enclosing wrapper renderer (e.g.
 *   ytd-guide-downloads-entry-renderer). The container is the parent of that unit.
 *
 * @param entryEl - The ytd-guide-entry-renderer element.
 * @returns The container, or the entry's parent when no known container is found.
 */
export function findReorderContainer(entryEl: HTMLElement): HTMLElement | null {
    const REORDER_CONTAINER_IDS = new Set(["items", "section-items", "expanded"]);
    let node: HTMLElement | null = entryEl;
    while (node !== null) {
        const parent: HTMLElement | null = node.parentElement;
        if (parent === null) break;
        if (parent.id && REORDER_CONTAINER_IDS.has(parent.id)) return parent;
        node = parent;
    }
    return entryEl.parentElement;
}

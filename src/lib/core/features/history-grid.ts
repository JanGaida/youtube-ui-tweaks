import type { Feature } from "../feature.types";
import { HISTORY_ICON, iconDataUri } from "../mastheadIcons";
import { HISTORY_COLUMNS_DEFAULT, HISTORY_COLUMNS_MAX, HISTORY_COLUMNS_MIN, type HistorySettings } from "../settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: history-grid feature — watch-history card grid (pure CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * Pure CSS: the watch-history page (`/feed/history`) renders its entries in day sections
//   ("Heute", "Gestern", ...) as horizontal rows. `layout: "grid"` turns every day section's
//   item container into a CSS grid and reflows each entry into a card (thumbnail above
//   title/meta). `layout: "list"` (default) emits NO rules — YouTube-native rows stay untouched.
//   `hideShorts` removes the Shorts entries; `hideSecondary` removes the right rail and lets the
//   content column take the freed width.
//
// * DOM: the page anchor is `ytd-browse[page-subtype="history"]` (pinned by the
//   `history-chips` scene probe). The section/day structure is
//   `ytd-item-section-renderer` → `#header` + `#contents` → entry renderers. The entry host is
//   either the classic `ytd-video-renderer` row or a lockup view model
//   (`.ytLockupViewModelHost`); both candidates are handled below.
//
// ? The entry internals are NOT fixture-verified yet — the `history-list` scene must be captured
//   (`npm run fixtures:capture -- history-list`) before the card selectors can be pruned. Dead
//   rules are harmless (they simply match nothing), same containment strategy as
//   `history-chips`. If the capture shows a third structure, adapt this builder — never guess.

/** Page anchor of the watch-history browse page (also the feature's CSS scope). */
export const HISTORY_PAGE_SCOPE = 'ytd-browse[page-subtype="history"]';

/** Day-section item container that becomes the grid. */
const SECTION_CONTENTS = `${HISTORY_PAGE_SCOPE} ytd-item-section-renderer > #contents`;

/** Entry hosts that occupy one grid cell. */
const ITEM_HOSTS = `${HISTORY_PAGE_SCOPE} ytd-video-renderer, ${HISTORY_PAGE_SCOPE} ytd-rich-item-renderer, ${HISTORY_PAGE_SCOPE} yt-lockup-view-model`;

// * Shorts on the history page render inside dedicated reel shelves per day section
//   (`ytd-item-section-renderer > #contents > ytd-reel-shelf-renderer`). Each entry links to
//   `/shorts/<id>`, so the href is a language- and structure-independent marker. Verified DOM
//   2026-11-28: `ytm-shorts-lockup-view-model-v2 > ytm-shorts-lockup-view-model > a[href^="/shorts/"]`.
// ! Single-level `:has()` only — Firefox drops a rule containing `:has()` inside `:has()`.

/** Dedicated Shorts reel shelves in the history day sections. */
export const HISTORY_SHORTS_SHELF = `${HISTORY_PAGE_SCOPE} ytd-reel-shelf-renderer:has(a[href*="/shorts/"])`;

/** Standalone Shorts entries outside a reel shelf (e.g. the Shorts filter view). */
export const HISTORY_SHORTS_ITEM = `${HISTORY_PAGE_SCOPE} :is(ytm-shorts-lockup-view-model-v2, ytm-shorts-lockup-view-model, yt-lockup-view-model, ytd-video-renderer):has(a[href*="/shorts/"])`;

// * The page's two-column host (`ytd-two-column-browse-results-renderer`) renders the entries in
//   `#primary` and the history rail (search, clear, pause, manage, activity links) in
//   `#secondary`. Descendant selectors (no `>`) tolerate wrapper changes; the page scope keeps
//   the rules off every other browse surface.
// ? The `#primary` host is NOT fixture-verified yet (same open capture as the card selectors) —
//   the rail's own `#secondary` element is pinned by the user-provided live DOM, 2026-11-28.

/** The browse page's two-column host (rail + content). */
export const HISTORY_COLUMNS_HOST = `${HISTORY_PAGE_SCOPE} ytd-two-column-browse-results-renderer`;

/** History right rail (search, clear all, pause, manage, activity links). */
export const HISTORY_SECONDARY = `${HISTORY_COLUMNS_HOST} #secondary`;

/** History content column that takes the freed width once the rail is hidden. */
export const HISTORY_PRIMARY = `${HISTORY_COLUMNS_HOST} #primary`;

// * Heading icon + day divider anchors (user-provided live DOM, 2026-11-29):
//   the page title is an `h1` inside `#page-header`; every day section renders
//   `ytd-item-section-header-renderer > #header > h2#title`. The icon lives on the h1 only,
//   where `1em` resolves against the page-title font size. The divider lives on the day h2 as
//   a leading `::before` segment plus a trailing `::after` segment, so both stay in the exact
//   same line box instead of centering against the header shell.

/** Page title of the watch-history browse page. */
export const HISTORY_PAGE_TITLE = `${HISTORY_PAGE_SCOPE} #page-header h1`;

/** Day-section header shell; only receives a width rule so the h2 can fill the row. */
export const HISTORY_DAY_HEADER = `${HISTORY_PAGE_SCOPE} ytd-item-section-header-renderer #header`;

/** Day-section heading text; owns the divider's own line box. */
export const HISTORY_DAY_TITLE = `${HISTORY_PAGE_SCOPE} ytd-item-section-header-renderer #title`;

/** Day-divider palette: native theme-adaptive gray (default). */
export const HISTORY_DIVIDER_GRAY = "var(--yt-spec-10-percent-layer, rgba(128, 128, 128, 0.3))";
/** Day-divider palette: YouTube brand red. */
export const HISTORY_DIVIDER_RED = "#ff0000";

/** Heading icon size relative to the heading font size. */
const HEADING_ICON_SIZE_EM = 1;
/** Gap between heading icon and text / text and divider. */
const HEADING_GAP_EM = 0.5;
/** Fixed length of the leading day-divider segment (left of the day text). */
const HEADING_DIVIDER_LEAD_EM = 2;

/** Mask-compatible data URI of the masthead history glyph. */
const HISTORY_ICON_URI = iconDataUri(HISTORY_ICON);

/** Base flex line shared by the heading text, icon and divider. */
const HISTORY_HEADING_BASE =
    `display: flex !important; flex-direction: row !important; align-items: center !important; ` +
    `gap: ${HEADING_GAP_EM}em !important;`;

/**
 * Day-heading line-box extension for the divider.
 *
 * * `flex: 1 1 auto` grows the h2 in a row header; `align-self: stretch` fills a column
 *   header's cross axis; together they guarantee free width for the divider segments.
 */
const HISTORY_HEADING_FILL =
    `${HISTORY_HEADING_BASE} flex: 1 1 auto !important; align-self: stretch !important; ` + `min-width: 0 !important;`;

/**
 * Clamps a persisted column count into the supported range.
 *
 * @param value - Raw persisted value.
 * @returns An integer in [HISTORY_COLUMNS_MIN, HISTORY_COLUMNS_MAX].
 */
export function clampHistoryColumns(value: number): number {
    if (!Number.isFinite(value)) return HISTORY_COLUMNS_DEFAULT;
    return Math.min(HISTORY_COLUMNS_MAX, Math.max(HISTORY_COLUMNS_MIN, Math.round(value)));
}

/**
 * Builds the watch-history grid CSS.
 *
 * @param slice - The history settings slice (`layout` + `columns`).
 * @returns CSS rule strings (empty for the native list layout).
 */
export function historyGridCss(slice: unknown): string[] {
    const settings = (slice ?? {}) as Partial<HistorySettings>;
    if (settings.layout !== "grid") return [];
    const columns = clampHistoryColumns(settings.columns ?? HISTORY_COLUMNS_DEFAULT);

    const rules: string[] = [
        // * Day-section container → grid. `minmax(0, 1fr)` keeps long titles from widening a
        //   cell; the native section header stays outside `#contents` and keeps its full width.
        `${SECTION_CONTENTS} { display: grid !important; grid-template-columns: repeat(${columns}, minmax(0, 1fr)) !important; column-gap: 16px !important; row-gap: 16px !important; align-items: start !important; width: 100% !important; }`,
        // * Infinite-scroll continuation rows must span the whole grid.
        `${SECTION_CONTENTS} > ytd-continuation-item-renderer { grid-column: 1 / -1 !important; }`,
        // * Shorts shelves are direct `#contents` children (see HISTORY_SHORTS_SHELF note above).
        //   Without the span the shelf becomes one narrow grid cell while `hideShorts` is off
        //   (the default), because the generic rule below turns every direct child into a cell.
        // ? A `ytd-rich-section-renderer` sibling is NOT added here: there is no history fixture
        //   proving that wrapper occurs inside the day-section `#contents` (2026-11-29).
        `${SECTION_CONTENTS} > ytd-reel-shelf-renderer { grid-column: 1 / -1 !important; }`,
        // * Grid cells never force a minimum content width.
        `${ITEM_HOSTS} { min-width: 0 !important; margin: 0 !important; }`,
        // * Classic row host → card: the dismissible wrapper becomes a column (thumbnail on top).
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer { display: block !important; width: auto !important; }`,
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer #dismissible { display: flex !important; flex-direction: column !important; align-items: stretch !important; }`,
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer #thumbnail-container { width: 100% !important; min-width: 0 !important; margin: 0 !important; }`,
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer #thumbnail, ${HISTORY_PAGE_SCOPE} ytd-video-renderer ytd-thumbnail { width: 100% !important; min-width: 0 !important; margin: 0 !important; }`,
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer #details { width: 100% !important; min-width: 0 !important; margin: 0 !important; padding-top: 8px !important; }`,
        `${HISTORY_PAGE_SCOPE} ytd-video-renderer #meta { width: 100% !important; min-width: 0 !important; }`,
        // * Modern lockup entry → card: force the vertical stack and a full-width image. The
        //   native card host is already a flex column (grid pages); the explicit `display` also
        //   covers a row variant whose horizontal layout is a grid instead of a flex row.
        `${HISTORY_PAGE_SCOPE} .ytLockupViewModelHost { display: flex !important; flex-direction: column !important; }`,
        `${HISTORY_PAGE_SCOPE} .ytLockupViewModelContentImage, ${HISTORY_PAGE_SCOPE} .ytThumbnailViewModelHost { width: 100% !important; max-width: none !important; }`,
        `${HISTORY_PAGE_SCOPE} .ytLockupMetadataViewModelMetadata { width: 100% !important; }`,
    ];
    return rules;
}

/**
 * Builds the Shorts-visibility CSS for the watch-history page.
 *
 * @param slice - The history settings slice (`hideShorts`).
 * @returns CSS rule strings (empty unless `hideShorts` is exactly `true`).
 */
export function historyShortsCss(slice: unknown): string[] {
    const settings = (slice ?? {}) as Partial<HistorySettings>;
    if (settings.hideShorts !== true) return [];
    return [
        `${HISTORY_SHORTS_SHELF} { display: none !important; }`,
        `${HISTORY_SHORTS_ITEM} { display: none !important; }`,
    ];
}

/**
 * Builds the right-column visibility CSS for the watch-history page.
 *
 * @param slice - The history settings slice (`hideSecondary`).
 * @returns CSS rule strings (empty unless `hideSecondary` is exactly `true`).
 */
export function historySecondaryCss(slice: unknown): string[] {
    const settings = (slice ?? {}) as Partial<HistorySettings>;
    if (settings.hideSecondary !== true) return [];
    return [
        `${HISTORY_SECONDARY} { display: none !important; }`,
        // * Hiding the rail alone leaves its track reserved: the host or its `#columns` wrapper
        //   may lay the two columns out as a CSS grid with a fixed second track (or a flex row
        //   whose child keeps its native width). Collapsing both wrappers to block removes the
        //   rail track, so the surviving content column owns the full host width regardless of
        //   which container YouTube uses for the split.
        `${HISTORY_COLUMNS_HOST} { display: block !important; }`,
        `${HISTORY_COLUMNS_HOST} #columns { display: block !important; width: 100% !important; max-width: none !important; }`,
        // * Lift the native width caps/limits of the content column itself.
        `${HISTORY_PRIMARY} { flex: 1 1 auto !important; width: 100% !important; max-width: none !important; grid-column: 1 / -1 !important; }`,
    ];
}

/**
 * Builds the heading decoration CSS for the watch-history page.
 *
 * * `showTitleIcon`: the masthead history glyph precedes the page title only. It is a
 *   `::before` mask box at `1em`, tinted `currentColor`, so it follows the page-title font
 *   size in both list and grid layouts. Day headings never receive the icon.
 * * `showDayDivider`: the day header shell and h2 grow to the full row width; the h2
 *   `::before` draws a short fixed leading segment and the `::after` fills the remaining
 *   width with a 2px trailing rule, framing the day text (`▬▬ Heute ──────`). Both segments
 *   share the h2 line box. The page title never receives a divider.
 * * `dayDividerColor`: `"red"` uses YouTube brand red; every other value falls back to the
 *   native 10% layer token. It colors both divider segments.
 *
 * @param slice - The history settings slice (`showTitleIcon` + `showDayDivider` + `dayDividerColor`).
 * @returns CSS rule strings (empty unless at least one flag is exactly `true`).
 */
export function historyHeadingsCss(slice: unknown): string[] {
    const settings = (slice ?? {}) as Partial<HistorySettings>;
    const rules: string[] = [];

    if (settings.showTitleIcon === true) {
        rules.push(`${HISTORY_PAGE_TITLE} { ${HISTORY_HEADING_BASE} }`);
        rules.push(
            `${HISTORY_PAGE_TITLE}::before { content: "" !important; display: block !important; flex: 0 0 auto !important; width: ${HEADING_ICON_SIZE_EM}em !important; height: ${HEADING_ICON_SIZE_EM}em !important; background-color: currentColor !important; -webkit-mask-image: ${HISTORY_ICON_URI} !important; mask-image: ${HISTORY_ICON_URI} !important; -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important; -webkit-mask-position: center !important; mask-position: center !important; -webkit-mask-size: contain !important; mask-size: contain !important; }`,
        );
    }

    if (settings.showDayDivider === true) {
        const color = settings.dayDividerColor === "red" ? HISTORY_DIVIDER_RED : HISTORY_DIVIDER_GRAY;
        // * The h2 only fills the header; the header itself can be content-sized inside the
        //   renderer's row. Grow the shell without touching its native direction/alignment.
        rules.push(
            `${HISTORY_DAY_HEADER} { flex: 1 1 auto !important; align-self: stretch !important; min-width: 0 !important; }`,
        );
        rules.push(`${HISTORY_DAY_TITLE} { ${HISTORY_HEADING_FILL} }`);
        // * Leading segment: short fixed rule before the day text.
        rules.push(
            `${HISTORY_DAY_TITLE}::before { content: "" !important; display: block !important; align-self: center !important; flex: 0 0 ${HEADING_DIVIDER_LEAD_EM}em !important; height: 2px !important; background: ${color} !important; }`,
        );
        // * Trailing segment: flexible rule from the text to the right content edge.
        rules.push(
            `${HISTORY_DAY_TITLE}::after { content: "" !important; align-self: center !important; flex: 1 1 auto !important; min-width: 0 !important; height: 2px !important; background: ${color} !important; }`,
        );
    }

    return rules;
}

/**
 * Builds the full watch-history page CSS: headings, Shorts visibility, the optional right
 * column hide, then the optional grid.
 *
 * @param slice - The history settings slice.
 * @returns CSS rule strings for the page.
 */
export function historyCss(slice: unknown): string[] {
    return [
        ...historyHeadingsCss(slice),
        ...historyShortsCss(slice),
        ...historySecondaryCss(slice),
        ...historyGridCss(slice),
    ];
}

/**
 * History-grid feature: card grid on the watch-history page (pure CSS).
 *
 * * DOM-Fixture: `history-list` scene in `src/lib/dev/fixtures/scenes.json` (manual capture, needs
 *   a logged-in session; fixture file is gitignored). Pure CSS → no run/restore behaviors.
 * note DECISION-LOG: own PageType `history` (page.ts) keeps the home-only layout features
 *   (`grid-styling`, `meta-split`, `dim-watched`) off this page; `text-shorten` stays registered
 *   for history so shortened views/dates survive the page split. The grid owns its card anatomy.
 * note DECISION-LOG: the feature also owns the `history.hideShorts` visibility rule (same slice,
 *   same page, pure CSS) — a second feature would duplicate the wiring for no benefit.
 * note DECISION-LOG: the `history.hideSecondary` rule rides the same slice/page/CSS path: hiding
 *   the rail and widening `#primary` is one visual decision, not a separate feature.
 * note DECISION-LOG: the heading icon and day divider are pure CSS chrome on the same page,
 *   slice and composer — same reasoning, no second feature. The icon lives on the page h1 only;
 *   the divider frames the day h2 with a fixed leading and a flexible trailing segment, both in
 *   the h2's own line box instead of centering against the day header shell.
 */
export const historyGridFeature: Feature = {
    id: "history-grid",
    settingsPath: "history",
    pages: {
        history: { css: historyCss },
    },
    liveApplyKeys: [
        "history.layout",
        "history.columns",
        "history.hideShorts",
        "history.hideSecondary",
        "history.showTitleIcon",
        "history.showDayDivider",
        "history.dayDividerColor",
    ],
};

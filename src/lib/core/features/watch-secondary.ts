import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import log, { SCOPES } from "../log";
import { requestLayoutRefresh } from "../observer";
import type { WatchSecondarySettings } from "../settings";
import {
    WATCH_SECONDARY_EXTRA_WIDTH_MIN,
    WATCH_SECONDARY_EXTRAS_MODES,
    WATCH_SECONDARY_ITEM_COUNT_MODES,
    WATCH_SECONDARY_ITEM_DEFAULT,
    WATCH_SECONDARY_ITEM_MAX,
    WATCH_SECONDARY_ITEM_MIN,
    WATCH_SECONDARY_LAYOUT_MODES,
    WATCH_SECONDARY_UNITS,
} from "../settings";
import { MAX_BASE_WIDTH, MIN_BASE_WIDTH, resolveDynamicColumns } from "./startpage-grid";
import { createSvgIcon } from "../icons-dom";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: watch-secondary feature — arrangement, width and page gutters
// ─────────────────────────────────────────────────────────────────────────────
// * The right-hand recommendations column (`ytd-watch-flexy #secondary`) is sized by
//   YouTube via the CSS variable `--ytd-watch-flexy-sidebar-width` (native default
//   402 px, native min-width 300 px). In `horizontal` the setting stores an ABSOLUTE width
//   plus a real CSS unit; the feature emits the pair verbatim:
//   - the variable keeps YouTube's own layout math consistent;
//   - the explicit element rule guarantees the chosen width even if YouTube clamps the
//     variable in its own `#secondary` rule.
//
// * `layoutMode` pins one of YouTube's own arrangements instead of inventing a layout:
//   - `dynamic` (default): YouTube-native. No arrangement, width or item-limit rules; only
//     the explicit `enforce`/`extraWidth` gutter rules are emitted.
//   - `vertical`: `#columns` stacks, the recommendation container, the live-chat container
//     and an active playlist move into `#below` (before `ytd-comments`, exactly where
//     YouTube puts them in its own single-column state), `#secondary` is hidden. The
//     metadata block and the playlist form a two-column split (description left, playlist
//     right) with YouTube's native sidebar width. The stored width is ignored; the item
//     limit applies.
//   - `horizontal`: `#columns` stays a row and the native floors are lifted so a wide
//     setting cannot overflow; the stored width applies. The pass also neutralizes
//     YouTube's newer split-scroll/fixed-panel state and pulls `#related` back into
//     `#secondary-inner` when YouTube left it elsewhere. The item limit is untouched.
//   - `tabs`: `#columns` stacks, a full-width tab host below the video holds comments,
//     recommendations and (optionally) chat + playlist; the stored width is ignored and the
//     item limit applies.
//   `dynamic` keeps the native composition and touches no nodes. `horizontal` additionally
//   resets YouTube's newer split-scroll/fixed-panel state and returns `#related` to
//   `#secondary-inner`; `vertical` and `tabs` move nodes, and `tabs` additionally owns the
//   injected tab host.
//
// * `0` HIDES the column (`display: none`) in `horizontal` — this is an explicit user
//   choice, not the native state. `dynamic`, `vertical` and `tabs` ignore the width.
// * Units are emitted as stored, so `vw` is viewport-responsive and `rem` follows the
//   root font size. `px` is fixed.
// * In `vertical`/`tabs`, `itemCount` limits the visible recommendation slots through
//   YouTube's own `displayed-items-count` (that is what stops the auto-load), and the
//   feature injects one "show more" button in YouTube's native continuation style because
//   the continuation type is data-driven. `itemCountMode` scales the count with the viewport
//   using the startpage reference-width formula. `dynamic`/`horizontal` leave the native
//   continuation untouched.
// * The registry regenerates the stylesheet on settings changes, runs the DOM passes after a
//   re-run, and calls the restore before that (and on section disable/kill-switch).
//
// ! YouTube switches layouts by MOVING nodes, not only by CSS: below ~1000 px it moves the
//   recommendation renderer out of `#secondary` into `#below` (`#secondary` becomes
//   `display: none`) and lifts the player out of `#primary`. That is why the arrangement
//   rules are gated on `:not([is-single-column])` — and why the column cannot be forced into
//   two columns below YouTube's own breakpoint with CSS alone.

/**
 * Hides the whole column (explicit user choice for width `0` in `horizontal`).
 *
 * ! In YouTube's single-column state (`[is-single-column]`) the recommendations are moved
 *   out of `#secondary` into `#below`, so hiding the column does not hide them there; the
 *   rule is only emitted for `horizontal`, which does not pin below the breakpoint.
 */
const HIDE_RULE = `ytd-watch-flexy #secondary { display: none !important; }`;

/**
 * Rules that pin the single-column (stacked) arrangement on a two-column page.
 *
 * * `:not([is-single-column])` is load-bearing: below YouTube's own breakpoint the page is
 *   already stacked (and YouTube has MOVED the recommendation renderer into `#below`, see
 *   `watch-secondary.fixture.test.ts`), so the override must stay out of that state.
 * * `flex: 0 0 auto` resets YouTube's `flex: 1 1 1e-9px` — in a column container that basis
 *   would collapse `#primary` to zero height.
 * * `min-width: 0` / `max-width: none` lift the two-column floors and caps so the player can
 *   use the whole row after the column is hidden.
 */
const SINGLE_COLUMN_RULES = [
    `ytd-watch-flexy:not([is-single-column]) #columns { display: flex !important; flex-direction: column !important; align-items: stretch !important; min-width: 0 !important; }`,
    `ytd-watch-flexy:not([is-single-column]) #primary { flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; max-width: none !important; padding-right: 0 !important; }`,
    // * The column is emptied by the DOM pass below and hidden the way YouTube hides it in its
    //   own single-column state.
    `ytd-watch-flexy:not([is-single-column]) #secondary { display: none !important; }`,
];

/**
 * Split markers for the `vertical` playlist layout.
 *
 * * The DOM pass moves a visible playlist into the metadata container and marks the
 *   container, the metadata block and the playlist. The grid rules are marker-scoped, so a
 *   video without a playlist keeps the plain stacked composition.
 * * `:not([is-single-column])` keeps YouTube's native single-column state untouched; the
 *   native composition already places playlist/comments itself below the breakpoint.
 */
const VERTICAL_SPLIT_ATTR = "data-yt-tweaks-secondary-split";
const VERTICAL_SPLIT_META_ATTR = "data-yt-tweaks-secondary-split-meta";
const VERTICAL_SPLIT_PLAYLIST_ATTR = "data-yt-tweaks-secondary-split-playlist";
const VERTICAL_SPLIT_SELECTOR = `ytd-watch-flexy:not([is-single-column]) [${VERTICAL_SPLIT_ATTR}]`;

/**
 * Rules that put the metadata block and the playlist side by side in `vertical`.
 *
 * * The playlist column follows YouTube's native sidebar width so the split matches the
 *   space the right column would have used; the metadata takes the remaining width.
 * * The `> *` rule makes every other media block (comments, recommendations, chat, shelves)
 *   span both columns; the two marker-scoped overrides place the metadata and playlist.
 */
const VERTICAL_SPLIT_RULES = [
    `${VERTICAL_SPLIT_SELECTOR} { display: grid !important; grid-template-columns: minmax(0, 1fr) minmax(300px, var(--ytd-watch-flexy-sidebar-width, 402px)) !important; column-gap: var(--ytd-watch-flexy-horizontal-page-margin, 24px) !important; align-items: start !important; }`,
    `${VERTICAL_SPLIT_SELECTOR} > * { grid-column: 1 / -1 !important; }`,
    `${VERTICAL_SPLIT_SELECTOR} > [${VERTICAL_SPLIT_META_ATTR}] { grid-column: 1 !important; min-width: 0 !important; }`,
    `${VERTICAL_SPLIT_SELECTOR} > [${VERTICAL_SPLIT_PLAYLIST_ATTR}] { grid-column: 2 !important; min-width: 0 !important; }`,
];

/**
 * Rules that pin the two-column arrangement where YouTube renders two columns.
 *
 * * `#primary` keeps its native `flex: 1 1 ...`, so it takes the remaining space next to the
 *   fixed-width `#secondary`; only the floors are lifted so a wide setting cannot overflow.
 * * Below YouTube's breakpoint the state cannot be forced in CSS (nodes are moved), so the
 *   native single-column layout wins there.
 */
const TWO_COLUMN_RULES = [
    `ytd-watch-flexy:not([is-single-column]) #columns { display: flex !important; flex-direction: row !important; min-width: 0 !important; }`,
    `ytd-watch-flexy:not([is-single-column]) #secondary { display: block !important; }`,
    `ytd-watch-flexy:not([is-single-column]) #primary { min-width: 0 !important; }`,
];

/**
 * Marker on the watch renderer while the `horizontal` pass owns the modern-layout reset.
 *
 * * Only the destructive position/height resets are marker-scoped: without it they would
 *   also run on YouTube's classic layout, where its own sticky/scroll behavior is correct.
 * * The DOM pass sets the marker only after it detected the new split-scroll/fixed-panel
 *   state; the restore removes it.
 */
const HORIZONTAL_LAYOUT_ATTR = "data-yt-tweaks-secondary";
const HORIZONTAL_LAYOUT_VALUE = "horizontal";
const HORIZONTAL_LAYOUT_SELECTOR = `ytd-watch-flexy[${HORIZONTAL_LAYOUT_ATTR}="${HORIZONTAL_LAYOUT_VALUE}"]`;

/** Child YouTube adds only in its split-scroll watch layout. */
const SPLIT_SCROLL_SPACER_ID = "secondary-split-scroll-spacer";

/** Reflected attributes of YouTube's newer split-scroll/fixed-panel watch layout. */
const MODERN_LAYOUT_ATTRS = [
    "split-scroll",
    "using-fixed-panel",
    "fixed-default-panels",
    "show-fixed-side-menu",
    "side-rail-dismissible-panels",
    "fixed-panel-watch-next",
    "side-rail-with-border",
] as const;

/** The two-column ↔ single-column state attributes YouTube toggles on resize. */
const COLUMN_STATE_ATTRS = ["is-two-columns_", "is-single-column"] as const;

/**
 * Custom-element properties YouTube's new layout exposes.
 *
 * * The values are the ones that switch the feature off. `null` clears the side-menu
 *   reference exactly like YouTube's own classic-layout rollback does.
 */
const MODERN_LAYOUT_PROPS: readonly (readonly [string, unknown])[] = [
    ["splitScroll", false],
    ["fixedDefaultPanels", false],
    ["fixedPanelWatchNext", false],
    ["sideRailDismissiblePanels", false],
    ["showFixedSideMenu", false],
    ["fixedSideMenu", null],
];

/** Engagement panels that would steal comments/description into the new side rail. */
const MODERN_PANEL_SELECTOR =
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"], ' +
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description"]';

/**
 * Rules that neutralize YouTube's split-scroll/fixed-panel watch layout in `horizontal`.
 *
 * * The spacer is the layout's own height reservation; keeping it would push the row apart.
 * * `#columns::after` and `--ytd-watch-flexy-fixed-side-menu-width` reserve the side rail's
 *   width outside the normal `#secondary` column.
 * * The position/height resets are marker-scoped so the classic layout keeps its own
 *   sticky/scroll behavior.
 */
const MODERN_LAYOUT_RULES = [
    `${HORIZONTAL_LAYOUT_SELECTOR} #${SPLIT_SCROLL_SPACER_ID} { display: none !important; }`,
    `${HORIZONTAL_LAYOUT_SELECTOR} #columns::after { width: 0 !important; display: none !important; }`,
    `${HORIZONTAL_LAYOUT_SELECTOR} { --ytd-watch-flexy-fixed-side-menu-width: 0px !important; }`,
    `${HORIZONTAL_LAYOUT_SELECTOR} #secondary { position: relative !important; inset: auto !important; flex: 0 0 auto !important; height: auto !important; max-height: none !important; overflow: visible !important; visibility: visible !important; opacity: 1 !important; }`,
    `${HORIZONTAL_LAYOUT_SELECTOR} #secondary-inner { position: static !important; transform: none !important; height: auto !important; overflow: visible !important; visibility: visible !important; opacity: 1 !important; }`,
    `${HORIZONTAL_LAYOUT_SELECTOR} .ytSideRailViewModelHost { display: none !important; }`,
];

// ─────────────────────────────────────────────────────────────────────────────
// MARK: item limit — visible recommendation slots + "show more"
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube limits the visible recommendation slots via `displayed-items-count` on the item
//   section (verified live 2026-11-22: 9 → 8 video items plus the Shorts shelf, 12 → 11) and
//   stops auto-loading while the limit is active — that is what removes the reported
//   auto-scroll.
// * The continuation TYPE (spinner vs button) comes from YouTube's data, not from
//   attributes: the forced grid keeps a spinner even with `limit-results`. So the native
//   continuation is hidden and this feature renders its own button that reveals the next
//   batch and triggers YouTube's continuation on demand via a click.
// * One button only: the native continuation is hidden both by a `#related` scope and by a
//   per-element marker. The marker is re-applied after every YouTube re-render, which keeps
//   the button count at one even when YouTube replaces the item section.
// * The injected button mirrors YouTube's own continuation button (full width, bordered,
//   CTA text) instead of the former small pill, so the single button matches the native look.

/** Marker on native continuation nodes hidden while the item limit is active. */
const NATIVE_MORE_ATTR = "data-yt-tweaks-secondary-native-more";

/** Both continuation component generations YouTube uses on the watch page. */
const CONTINUATION_TAGS = "ytd-continuation-item-renderer, yt-continuation-item-renderer";

const ITEM_LIMIT_RULES = [
    `ytd-watch-flexy:not([is-single-column]) #related ytd-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related yt-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related #continuations, ytd-watch-flexy:not([is-single-column]) #related ~ ytd-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related ~ yt-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related ~ #continuations, [${NATIVE_MORE_ATTR}] { display: none !important; }`,
    `.yt-tweaks-secondary-more { display: block; width: 100%; box-sizing: border-box; margin: 12px 0 4px; padding: 8px 16px; border: 1px solid var(--yt-spec-10-percent-layer, rgba(128, 128, 128, 0.3)); border-radius: 18px; background: transparent; color: var(--yt-spec-call-to-action, #3ea6ff); font: 500 14px/20px "Roboto", "Arial", sans-serif; text-align: center; cursor: pointer; }`,
    `.yt-tweaks-secondary-more:hover { background: var(--yt-spec-badge-chip-background, rgba(128, 128, 128, 0.1)); }`,
    `.yt-tweaks-secondary-more:active { background: var(--yt-spec-badge-chip-background, rgba(128, 128, 128, 0.16)); }`,
    `.yt-tweaks-secondary-more[hidden] { display: none !important; }`,
    // * Touch: the full-width button keeps its look but reaches the 44 px finger height.
    `@media (pointer: coarse) { .yt-tweaks-secondary-more { min-height: 44px; touch-action: manipulation; } }`,
];

// ─────────────────────────────────────────────────────────────────────────────
// MARK: tab view — comments / recommendations / extras under the video
// ─────────────────────────────────────────────────────────────────────────────
// * `tabs` replaces the stacked column with one full-width host below the video. The host
//   owns a horizontal track (one pane per tab), two full-height edge rails and a hidden
//   live region. Comments, recommendations and (optionally) chat + playlist are moved into
//   the panes; the original parents/siblings are recorded for an exact restore.
// * The host height is fixed so each pane scrolls internally; the page itself only scrolls
//   to the host. Rails reserve their width with pane padding, so content is never covered.
// * Only the active pane is reachable: inactive panes are `inert` + `aria-hidden`, while the
//   rails stay focusable buttons. There is deliberately no tab bar and no wrap-around.

const TABS_HOST_ATTR = "data-yt-tweaks-watch-tabs";
const TABS_PANE_ATTR = "data-yt-tweaks-tab";
const TABS_DIR_ATTR = "data-yt-tweaks-tab-dir";
const TABS_EXTRAS_ATTR = "data-yt-tweaks-watch-extras";

const TABS_HOST_CLASS = "yt-tweaks-watch-tabs";
const TABS_VIEWPORT_CLASS = "yt-tweaks-watch-tabs-viewport";
const TABS_TRACK_CLASS = "yt-tweaks-watch-tabs-track";
const TABS_PANE_CLASS = "yt-tweaks-watch-tabs-pane";
const TABS_RAIL_CLASS = "yt-tweaks-watch-tabs-rail";
const TABS_LIVE_CLASS = "yt-tweaks-watch-tabs-live";
const TABS_EXTRAS_CLASS = "yt-tweaks-watch-extras";

/** Tab keys in their fixed order; the extras tab only exists when it has content. */
type SecondaryTab = "comments" | "recommendations" | "extras";

const TAB_ORDER: readonly SecondaryTab[] = ["comments", "recommendations", "extras"];

const TAB_LABELS: Record<string, Record<SecondaryTab, string>> = {
    de: { comments: "Kommentare", recommendations: "Empfehlungen", extras: "Extras" },
    en: { comments: "Comments", recommendations: "Recommendations", extras: "Extras" },
};

const TAB_RAIL_LABELS: Record<string, { prev: string; next: string; group: string }> = {
    de: { prev: "Vorheriger Tab", next: "Nächster Tab", group: "Bereiche" },
    en: { prev: "Previous tab", next: "Next tab", group: "Sections" },
};

const TABS_RAIL_SELECTOR = `.${TABS_HOST_CLASS} > .${TABS_RAIL_CLASS}`;

const TAB_VIEW_RULES = [
    `.${TABS_HOST_CLASS} { position: relative !important; display: block !important; width: 100% !important; height: clamp(420px, 60vh, 960px) !important; margin: 16px 0; overflow: hidden !important; isolation: isolate; --yt-tweaks-tabs-count: 2; --yt-tweaks-tabs-index: 0; --yt-tweaks-tabs-rail: clamp(40px, 4vw, 64px); }`,
    `.${TABS_VIEWPORT_CLASS} { display: block !important; width: calc(100% - 2 * var(--yt-tweaks-tabs-rail)) !important; height: 100% !important; margin-inline: var(--yt-tweaks-tabs-rail); overflow: hidden !important; }`,
    `.${TABS_TRACK_CLASS} { display: flex !important; flex-direction: row; width: calc(var(--yt-tweaks-tabs-count) * 100%); height: 100% !important; transform: translate3d(calc(var(--yt-tweaks-tabs-index) * -100% / var(--yt-tweaks-tabs-count)), 0, 0); transition: transform 260ms cubic-bezier(0.2, 0, 0, 1); will-change: transform; }`,
    `.${TABS_PANE_CLASS} { flex: 0 0 calc(100% / var(--yt-tweaks-tabs-count)); width: calc(100% / var(--yt-tweaks-tabs-count)); height: 100% !important; overflow-x: hidden; overflow-y: auto !important; overscroll-behavior: contain; box-sizing: border-box; }`,
    `${TABS_RAIL_SELECTOR} { position: absolute !important; top: 0 !important; bottom: 0 !important; z-index: 10 !important; display: flex !important; align-items: center !important; justify-content: center !important; width: var(--yt-tweaks-tabs-rail) !important; height: auto !important; padding: 0 !important; border: 0 !important; background: transparent !important; color: var(--yt-spec-text-secondary, inherit); cursor: pointer; pointer-events: auto !important; opacity: 1; }`,
    `${TABS_RAIL_SELECTOR}::before { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(var(--yt-tweaks-tabs-rail-dir, to right), rgba(128, 128, 128, 0.1), transparent); }`,
    `${TABS_RAIL_SELECTOR}::after { content: ""; position: absolute; top: 50%; left: 50%; width: 32px; height: 32px; transform: translate(-50%, -50%); border-radius: 50%; pointer-events: none; background: var(--yt-spec-badge-chip-background, rgba(128, 128, 128, 0.16)); transition: transform 140ms ease, background-color 140ms ease; }`,
    `${TABS_RAIL_SELECTOR} > svg { position: relative; z-index: 1; opacity: 0.78; transition: opacity 140ms ease; }`,
    `${TABS_RAIL_SELECTOR}:hover > svg, ${TABS_RAIL_SELECTOR}:focus-visible > svg { opacity: 1; }`,
    `${TABS_RAIL_SELECTOR}:hover::after, ${TABS_RAIL_SELECTOR}:focus-visible::after { transform: translate(-50%, -50%) scale(1.08); background: var(--yt-spec-badge-chip-background, rgba(128, 128, 128, 0.24)); }`,
    `${TABS_RAIL_SELECTOR}:focus-visible { outline: none; }`,
    `${TABS_RAIL_SELECTOR}:focus-visible::after { box-shadow: 0 0 0 2px var(--yt-spec-call-to-action, #3ea6ff); }`,
    `${TABS_RAIL_SELECTOR}[${TABS_DIR_ATTR}="prev"] { left: 0 !important; --yt-tweaks-tabs-rail-dir: to right; }`,
    `${TABS_RAIL_SELECTOR}[${TABS_DIR_ATTR}="next"] { right: 0 !important; --yt-tweaks-tabs-rail-dir: to left; }`,
    `${TABS_RAIL_SELECTOR}[hidden] { display: none !important; }`,
    `.${TABS_PANE_CLASS}[${TABS_PANE_ATTR}="recommendations"] ytd-continuation-item-renderer { display: none !important; }`,
    `.${TABS_LIVE_CLASS} { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); clip-path: inset(50%); white-space: nowrap; border: 0; }`,
    `.${TABS_EXTRAS_CLASS} { display: grid; gap: 16px; width: 100%; }`,
    `.${TABS_EXTRAS_CLASS}:empty { display: none; }`,
    `@media (prefers-reduced-motion: reduce) { .${TABS_TRACK_CLASS} { transition: none !important; } }`,
    // * Touch: the side rails carry the only prev/next control, so widen the reserved strip
    //   to a 44 px minimum and drop the double-tap zoom delay on the rails.
    `@media (pointer: coarse) { .${TABS_HOST_CLASS} { --yt-tweaks-tabs-rail: clamp(44px, 5vw, 64px); } ${TABS_RAIL_SELECTOR} { touch-action: manipulation; } }`,
];

/** Marker on the injected button (idempotency + restore). */
const MORE_BUTTON_ATTR = "data-yt-tweaks-secondary-more";

/** Marker on the item section once its visible count is under our control. */
const LIMIT_MARKER = "data-yt-tweaks-item-limit";

/** YouTube's own "how many slots are visible" attribute on the item section. */
const LIMIT_ATTR = "displayed-items-count";

/** YouTube's "results are limited" flag on the recommendations renderer. */
const LIMIT_RESULTS_ATTR = "limit-results";

/** Button labels (core-side; the panel i18n lives in the GUI layer). */
const MORE_BUTTON_LABELS: Record<string, string> = { de: "Mehr anzeigen", en: "Show more" };

/**
 * Formats a CSS number without float garbage.
 *
 * @param value - Finite width value.
 * @returns The value rounded to at most four decimals, as a CSS-safe string.
 */
function formatCssNumber(value: number): string {
    return String(Number(value.toFixed(4)));
}

/**
 * Resolves the stored unit to a supported CSS unit.
 *
 * @param unit - Persisted/stored unit (untrusted).
 * @returns The unit when supported, otherwise `px`.
 */
function resolveUnit(unit: unknown): string {
    return typeof unit === "string" && (WATCH_SECONDARY_UNITS as readonly string[]).includes(unit) ? unit : "px";
}

/**
 * Returns the extra width as a CSS length, or `null` when it is zero/invalid.
 *
 * @param s - The watchSecondary settings slice.
 * @returns A CSS length such as `100px`, `6rem` or `5vw`, or `null`.
 */
function extraWidthCss(s: WatchSecondarySettings): string | null {
    if (typeof s.extraWidth !== "number" || !Number.isFinite(s.extraWidth) || s.extraWidth <= 0) return null;
    return `${formatCssNumber(s.extraWidth)}${resolveUnit(s.extraWidthUnit)}`;
}

/**
 * Builds the side-gutter rules that sit on top of YouTube's native layout calculation.
 *
 * * `enforce: false` emits nothing — YouTube's native responsive layout stays untouched.
 * * The cap grows by the stored extra width; the native side-gutter sources shrink by half
 *   of it (`max(0px, …)` clamps at 0). Both use YouTube's own variables, so the rule follows
 *   the native cap/sidebar math instead of hard-coding 1754px/24px.
 * * The theater player lives in `#full-bleed-container`, outside `#columns`; no rule here
 *   touches it.
 * * `ytd-watch-grid` is the newer layout variant: its gutters are margins on
 *   `#primary`/`#secondary` instead of padding, and its single-column state is
 *   `:not([is-two-columns_])`.
 *
 * @param s - The watchSecondary settings slice.
 * @returns CSS rule strings (empty when `enforce` is off).
 */
function watchSideCss(s: WatchSecondarySettings): string[] {
    if (!s.enforce) return [];
    const extra = extraWidthCss(s);
    const flexyGutter = extra
        ? `max(0px, calc(var(--ytd-watch-flexy-horizontal-page-margin) - ${extra} / 2))`
        : `var(--ytd-watch-flexy-horizontal-page-margin)`;
    const gridGutter = extra
        ? `max(0px, calc(var(--ytd-watch-grid-horizontal-page-margins) - ${extra} / 2))`
        : `var(--ytd-watch-grid-horizontal-page-margins)`;
    const rules: string[] = [];

    if (extra) {
        rules.push(
            `ytd-watch-flexy #columns { max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen) + var(--ytd-watch-flexy-sidebar-width) + var(--ytd-watch-flexy-horizontal-page-margin) * 3 + ${extra}) !important; }`,
            `ytd-watch-grid #columns, ytd-watch-grid #fixed-columns-secondary { max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen) + var(--ytd-watch-flexy-sidebar-width) + var(--ytd-watch-grid-horizontal-page-margins) * 3 + ${extra}) !important; }`,
        );
    }

    // * Our stacked/tab layouts hide `#secondary`; the right-side gutter then comes from
    //   `#primary`, so both sides are pinned explicitly.
    if (s.layoutMode === "vertical" || s.layoutMode === "tabs") {
        rules.push(
            `ytd-watch-flexy #primary { margin-left: ${flexyGutter} !important; margin-right: ${flexyGutter} !important; padding-right: 0 !important; }`,
        );
    } else {
        rules.push(
            `ytd-watch-flexy #primary { margin-left: ${flexyGutter} !important; }`,
            `ytd-watch-flexy #secondary { padding-right: ${flexyGutter} !important; }`,
            `ytd-watch-flexy[is-single-column] #primary { padding-right: ${flexyGutter} !important; }`,
        );
    }

    rules.push(
        `ytd-watch-grid #primary { margin-left: ${gridGutter} !important; }`,
        `ytd-watch-grid #secondary { margin-right: ${gridGutter} !important; }`,
        `ytd-watch-grid:not([is-two-columns_]) #primary { margin-right: ${gridGutter} !important; }`,
    );
    return rules;
}

/**
 * Builds the `/embed/<id>` CSS: the body owns the player box, so `border-box` +
 * `padding-inline` insets the player without touching its internal sizing.
 *
 * * `enforce: false` leaves YouTube's embed layout untouched.
 * * The native embed has no CSS variable for its horizontal page margin; 24px mirrors the
 *   watch page's `--ytd-watch-flexy-horizontal-page-margin`.
 *
 * @param slice - The watchSecondary settings slice.
 * @returns CSS rule strings (empty when disabled or not enforced).
 */
function watchEmbedCss(slice: unknown): string[] {
    const s = slice as WatchSecondarySettings;
    if (!s.enabled || !s.enforce) return [];
    const extra = extraWidthCss(s);
    const gutter = extra ? `max(0px, calc(24px - ${extra} / 2))` : "24px";
    return [`html body { box-sizing: border-box !important; padding-inline: ${gutter} !important; }`];
}

/**
 * Builds the secondary-column CSS for the stored mode, width + unit.
 *
 * @param slice - The watchSecondary settings slice.
 * @returns CSS rule strings (empty for disabled/invalid values).
 */
function watchSecondaryCss(slice: unknown): string[] {
    const s = slice as WatchSecondarySettings;
    if (!s.enabled) return [];
    const sideRules = watchSideCss(s);
    // * The item limit and its button belong to the stacked/tab layouts; `dynamic` is
    //   YouTube-native and `horizontal` leaves YouTube's continuation untouched.
    const limitRules = [...ITEM_LIMIT_RULES];
    // * `dynamic` is the native mode: no width, no item limit, only the explicit gutters.
    if (s.layoutMode === "dynamic") return sideRules;
    // * `vertical` and `tabs` have no column width: the stored value is ignored on purpose.
    if (s.layoutMode === "vertical")
        return [...SINGLE_COLUMN_RULES, ...VERTICAL_SPLIT_RULES, ...limitRules, ...sideRules];
    if (s.layoutMode === "tabs") return [...SINGLE_COLUMN_RULES, ...limitRules, ...TAB_VIEW_RULES, ...sideRules];
    // * Only `horizontal` reaches the width rules; an unknown value falls back to native.
    if (s.layoutMode !== "horizontal") return sideRules;
    if (typeof s.width !== "number" || !Number.isFinite(s.width) || s.width < 0) return sideRules;
    if (s.width === 0) return [HIDE_RULE, ...sideRules];
    const size = `${formatCssNumber(s.width)}${resolveUnit(s.widthUnit)}`;
    return [
        `ytd-watch-flexy { --ytd-watch-flexy-sidebar-width: ${size} !important; }`,
        `ytd-watch-flexy #secondary { width: ${size} !important; min-width: ${size} !important; max-width: ${size} !important; }`,
        ...TWO_COLUMN_RULES,
        ...MODERN_LAYOUT_RULES,
        ...sideRules,
    ];
}

/**
 * Validates the watchSecondary slice.
 *
 * @param slice - The watchSecondary settings slice.
 * @returns Validation errors (empty when all valid).
 */
function validateWatchSecondary(slice: unknown): ValidationError[] {
    const s = slice as WatchSecondarySettings;
    const errors: ValidationError[] = [];
    if (typeof s.enabled !== "boolean") {
        errors.push({ path: "watchSecondary.enabled", message: "Must be a boolean" });
    }
    if (
        typeof s.layoutMode !== "string" ||
        !(WATCH_SECONDARY_LAYOUT_MODES as readonly string[]).includes(s.layoutMode)
    ) {
        errors.push({
            path: "watchSecondary.layoutMode",
            message: `Must be one of ${WATCH_SECONDARY_LAYOUT_MODES.join(", ")}`,
        });
    }
    if (typeof s.width !== "number" || !Number.isFinite(s.width) || s.width < 0) {
        errors.push({
            path: "watchSecondary.width",
            message: "Must be a finite width >= 0 (0 hides the column)",
        });
    }
    if (typeof s.widthUnit !== "string" || !(WATCH_SECONDARY_UNITS as readonly string[]).includes(s.widthUnit)) {
        errors.push({
            path: "watchSecondary.widthUnit",
            message: `Must be one of ${WATCH_SECONDARY_UNITS.join(", ")}`,
        });
    }
    if (
        typeof s.itemCount !== "number" ||
        !Number.isFinite(s.itemCount) ||
        Math.round(s.itemCount) !== s.itemCount ||
        s.itemCount < WATCH_SECONDARY_ITEM_MIN ||
        s.itemCount > WATCH_SECONDARY_ITEM_MAX
    ) {
        errors.push({
            path: "watchSecondary.itemCount",
            message: `Must be an integer between ${WATCH_SECONDARY_ITEM_MIN} and ${WATCH_SECONDARY_ITEM_MAX}`,
        });
    }
    if (
        typeof s.itemCountMode !== "string" ||
        !(WATCH_SECONDARY_ITEM_COUNT_MODES as readonly string[]).includes(s.itemCountMode)
    ) {
        errors.push({
            path: "watchSecondary.itemCountMode",
            message: `Must be one of ${WATCH_SECONDARY_ITEM_COUNT_MODES.join(", ")}`,
        });
    }
    if (typeof s.itemBaseWidth !== "number" || !Number.isFinite(s.itemBaseWidth) || s.itemBaseWidth <= 0) {
        errors.push({
            path: "watchSecondary.itemBaseWidth",
            message: "Must be a finite width > 0",
        });
    }
    if (
        typeof s.extrasMode !== "string" ||
        !(WATCH_SECONDARY_EXTRAS_MODES as readonly string[]).includes(s.extrasMode)
    ) {
        errors.push({
            path: "watchSecondary.extrasMode",
            message: `Must be one of ${WATCH_SECONDARY_EXTRAS_MODES.join(", ")}`,
        });
    }
    if (typeof s.enforce !== "boolean") {
        errors.push({
            path: "watchSecondary.enforce",
            message: "Must be a boolean",
        });
    }
    if (
        typeof s.extraWidth !== "number" ||
        !Number.isFinite(s.extraWidth) ||
        s.extraWidth < WATCH_SECONDARY_EXTRA_WIDTH_MIN
    ) {
        errors.push({
            path: "watchSecondary.extraWidth",
            message: `Must be a finite width >= ${WATCH_SECONDARY_EXTRA_WIDTH_MIN}`,
        });
    }
    if (
        typeof s.extraWidthUnit !== "string" ||
        !(WATCH_SECONDARY_UNITS as readonly string[]).includes(s.extraWidthUnit)
    ) {
        errors.push({
            path: "watchSecondary.extraWidthUnit",
            message: `Must be one of ${WATCH_SECONDARY_UNITS.join(", ")}`,
        });
    }
    return errors;
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: vertical DOM pass — the native single-column composition
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube's own single-column state does not keep the recommendations in `#secondary`: it
//   moves `#related` (chips + renderer) into `#below`, directly BEFORE `ytd-comments`, and
//   moves the live-chat container into `#below` (verified 2026-11-22). CSS alone cannot
//   reorder across those parents, so pinning `vertical` on a two-column page needs the same
//   move. The pass is idempotent, observes the container for YouTube's own re-parenting, and
//   restores the original positions on mode change, section disable and kill-switch.

/** A node moved by the vertical pass, with its original position for restore. */
interface RelocatedNode {
    node: Element;
    parent: Element;
    next: Node | null;
}

/** An attribute the vertical pass overrides, with its original value for restore. */
interface AttrSnapshot {
    el: Element;
    name: string;
    value: string | null;
}

/** A node moved by the horizontal pass, with its destination and original position. */
interface HorizontalRelocation {
    node: Element;
    parent: Element;
    next: Node | null;
    destination: Element;
}

/** A custom-element property overridden by the horizontal pass, snapshotted for restore. */
interface PropertySnapshot {
    el: HTMLElement;
    name: string;
    hadOwn: boolean;
    value: unknown;
}

/** The comments element whose `hidden` flag the horizontal pass cleared. */
interface HiddenCommentsSnapshot {
    el: HTMLElement;
    hidden: boolean;
}

/** An engagement-panel `visibility` value overridden by the horizontal pass. */
interface VisibilitySnapshot {
    el: Element;
    value: string | null;
}

/**
 * Attributes YouTube itself sets in its single-column state to switch the recommendation
 * list to the grid view (`#contents` becomes a CSS grid with `secondary-grid-columns`
 * columns; verified 2026-11-22: 2 columns from ~668 px, 1 below).
 */
const GRID_ATTRS: readonly (readonly [string, string])[] = [
    ["is-grid-view-enabled", ""],
    ["lockup-container-type", "2"],
];

let relocated: RelocatedNode[] = [];
let attrSnapshots: AttrSnapshot[] = [];
let unhandledSecondarySignature: string | null = null;
let horizontalRelocated: HorizontalRelocation[] = [];
let modernAttrSnapshots: AttrSnapshot[] = [];
let modernPropSnapshots: PropertySnapshot[] = [];
let hiddenCommentsSnapshot: HiddenCommentsSnapshot | null = null;
let panelVisibilitySnapshots: VisibilitySnapshot[] = [];
let layoutResizeTimer: ReturnType<typeof setTimeout> | null = null;
let layoutObserver: MutationObserver | null = null;
let layoutObserverRoot: Element | null = null;
let reapplyTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Records a node's current position before the vertical pass moves it.
 *
 * @param node - The node about to be moved.
 */
function rememberRelocation(node: Element): void {
    if (relocated.some((entry) => entry.node === node)) return;
    const parent = node.parentElement;
    if (!parent) return;
    relocated.push({ node, parent, next: node.nextSibling });
}

/**
 * Switches the recommendation container to YouTube's own grid view.
 *
 * * The grid is not styled by us: the attributes make YouTube's CSS lay `#contents` out as a
 *   CSS grid, so the card count per row follows the same rule as in YouTube's single-column
 *   state. Original attribute values are recorded for the restore.
 */
function applyGridView(): void {
    const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer");
    const section = renderer?.querySelector("ytd-item-section-renderer") ?? null;
    for (const el of [renderer, section]) {
        if (!el) continue;
        for (const [name, value] of GRID_ATTRS) {
            if (el.getAttribute(name) === value) continue;
            if (!attrSnapshots.some((snap) => snap.el === el && snap.name === name)) {
                attrSnapshots.push({ el, name, value: el.getAttribute(name) });
            }
            el.setAttribute(name, value);
        }
    }
}

/** Restores every overridden attribute to its original value (or removes it). */
function restoreGridView(): void {
    for (const snap of [...attrSnapshots].reverse()) {
        if (!snap.el.isConnected) continue;
        if (snap.value === null) snap.el.removeAttribute(snap.name);
        else snap.el.setAttribute(snap.name, snap.value);
    }
    attrSnapshots = [];
}

/** Removes every `vertical` split marker below the given root (and on the root itself). */
function clearVerticalSplitMarkers(root: ParentNode = document): void {
    for (const attr of [VERTICAL_SPLIT_ATTR, VERTICAL_SPLIT_META_ATTR, VERTICAL_SPLIT_PLAYLIST_ATTR]) {
        if (root instanceof Element && root.hasAttribute(attr)) root.removeAttribute(attr);
        root.querySelectorAll(`[${attr}]`).forEach((el) => el.removeAttribute(attr));
    }
}

/**
 * Logs visible, non-empty `#secondary-inner` children the vertical pass does not relocate.
 *
 * * Only a diagnostic: ads/promos/`#panels` are intentionally left hidden. A new YouTube
 *   widget that must survive would otherwise disappear silently with `#secondary`.
 * * Deduplicated per video and content signature so the observer does not spam the log.
 */
function reportUnhandledSecondaryContent(flexy: HTMLElement, handled: readonly (Element | null)[]): void {
    const inner = flexy.querySelector<HTMLElement>("#secondary-inner");
    if (!inner) return;
    const unhandled: string[] = [];
    for (const child of Array.from(inner.children)) {
        if (handled.includes(child) || !isAvailableExtra(child as HTMLElement)) continue;
        if (child.id === "panels") continue;
        unhandled.push(child.id || child.tagName.toLowerCase());
    }
    const signature = [currentVideoId(), ...unhandled].join("|");
    if (signature === unhandledSecondarySignature) return;
    unhandledSecondarySignature = signature;
    if (unhandled.length > 0) {
        log.debug(SCOPES.RUN, "watch-secondary vertical: unhandled secondary content", {
            videoId: currentVideoId(),
            unhandled,
        });
    }
}

/**
 * Moves a visible playlist beside the metadata block and marks the split.
 *
 * * The classic live structure keeps the metadata inside `#below`; the older variant keeps
 *   it directly under `#primary-inner`. Either container becomes the grid host.
 * * Hidden/empty playlist renderers are left alone (YouTube keeps one around on ordinary
 *   videos; moving it would create a pointless empty column).
 * * The move is recorded with the same relocation list as the other vertical nodes, so the
 *   existing restore puts it back exactly.
 */
function applyPlaylistSplit(flexy: HTMLElement): void {
    const playlist =
        Array.from(flexy.querySelectorAll<HTMLElement>("ytd-playlist-panel-renderer")).find(isAvailableExtra) ?? null;
    const metadata = flexy.querySelector<HTMLElement>("ytd-watch-metadata");
    // * Use the metadata's own `#below` ancestor so a different nesting depth still works.
    const below = metadata?.closest<HTMLElement>("#below") ?? null;
    const primaryInner = flexy.querySelector<HTMLElement>("#primary-inner");
    if (!playlist || !metadata || !primaryInner) {
        clearVerticalSplitMarkers(flexy);
        return;
    }
    const container = below?.contains(metadata) ? below : primaryInner.contains(metadata) ? primaryInner : null;
    if (!container) {
        clearVerticalSplitMarkers(flexy);
        return;
    }
    const block = directChildContaining(container, metadata) ?? metadata;
    if (block.parentElement !== container) {
        clearVerticalSplitMarkers(flexy);
        return;
    }
    if (playlist.parentElement !== container || playlist.previousElementSibling !== block) {
        rememberRelocation(playlist);
        container.insertBefore(playlist, block.nextSibling);
    }

    clearVerticalSplitMarkers(flexy);
    container.setAttribute(VERTICAL_SPLIT_ATTR, "");
    block.setAttribute(VERTICAL_SPLIT_META_ATTR, "");
    playlist.setAttribute(VERTICAL_SPLIT_PLAYLIST_ATTR, "");
}

/**
 * Moves the recommendation container, the live-chat container and an active playlist into
 * the native single-column position inside `#below`; a playlist is placed beside the
 * metadata block.
 *
 * @returns Nothing; the DOM is mutated in place. No-op outside the two-column state.
 */
function relocateVertical(): void {
    const flexy = activeWatchFlexy() ?? document.querySelector<HTMLElement>("ytd-watch-flexy");
    if (!flexy) return;
    if (flexy.hasAttribute("is-single-column")) {
        // * YouTube owns this composition; a stale marker would re-apply the grid after a
        //   resize back to the two-column state before the next pass corrects it.
        clearVerticalSplitMarkers(flexy);
        return;
    }
    const related = flexy.querySelector<HTMLElement>("#secondary-inner #related");
    const comments =
        flexy.querySelector<HTMLElement>("#below ytd-comments#comments") ??
        flexy.querySelector<HTMLElement>("ytd-comments#comments");
    if (related && comments?.parentElement) {
        const host = comments.parentElement;
        if (related.nextElementSibling !== comments) {
            rememberRelocation(related);
            host.insertBefore(related, comments);
        }
    }
    const chat = flexy.querySelector<HTMLElement>("#secondary-inner #chat-container");
    const below = flexy.querySelector<HTMLElement>("#primary-inner > #below");
    if (chat && below && chat.parentElement !== below) {
        rememberRelocation(chat);
        below.insertBefore(chat, below.firstChild);
    }
    applyPlaylistSplit(flexy);
    reportUnhandledSecondaryContent(flexy, [
        related,
        chat,
        flexy.querySelector<HTMLElement>(`[${VERTICAL_SPLIT_PLAYLIST_ATTR}]`),
    ]);
    applyGridView();
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: horizontal DOM pass — modern split-scroll/fixed-panel reset
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube's 2026 split-scroll/fixed-panel layout keeps the recommendation column in the
//   DOM but adds `#secondary-split-scroll-spacer`, reserves width via
//   `--ytd-watch-flexy-fixed-side-menu-width` / `#columns::after`, and can move `#related`
//   out of `#secondary-inner`. `horizontal` must undo that state; pure CSS left the column
//   present but visually detached from the classic row.
// * The pass is scoped to the two-column state: below YouTube's breakpoint its native
//   single-column composition wins and everything this pass changed is reverted.

/** Records an attribute before the horizontal pass removes it. */
function snapshotModernAttr(el: Element, name: string): void {
    if (modernAttrSnapshots.some((snap) => snap.el === el && snap.name === name)) return;
    modernAttrSnapshots.push({ el, name, value: el.getAttribute(name) });
}

/**
 * Writes a custom-element property while recording its original value.
 *
 * @param el - The watch renderer.
 * @param name - Property name.
 * @param value - Value that switches the layout state off.
 * @returns True when the property changed.
 */
function setModernProp(el: HTMLElement, name: string, value: unknown): boolean {
    const record = el as unknown as Record<string, unknown>;
    if (!(name in record)) return false;
    if (Object.is(record[name], value)) return false;
    if (!modernPropSnapshots.some((snap) => snap.el === el && snap.name === name)) {
        modernPropSnapshots.push({
            el,
            name,
            hadOwn: Object.prototype.hasOwnProperty.call(record, name),
            value: record[name],
        });
    }
    try {
        record[name] = value;
        // * A YouTube accessor may ignore the write; only report a real change so the
        //   observer/resize path cannot loop on a property the page refuses to release.
        return Object.is(record[name], value);
    } catch {
        return false;
    }
}

/**
 * Detects YouTube's newer split-scroll/fixed-panel watch layout.
 *
 * @param flexy - The active watch renderer.
 * @returns True when any of the new layout signals is present.
 */
function isModernWatchLayout(flexy: HTMLElement): boolean {
    if (flexy.querySelector(`#${SPLIT_SCROLL_SPACER_ID}`)) return true;
    if (MODERN_LAYOUT_ATTRS.some((name) => flexy.hasAttribute(name))) return true;
    const record = flexy as unknown as Record<string, unknown>;
    return MODERN_LAYOUT_PROPS.some(([name]) => Boolean(record[name]));
}

/**
 * Moves `#related` into `#secondary-inner` and clears the new layout state.
 *
 * @param flexy - The active watch renderer.
 * @returns True when the DOM changed.
 */
function clearModernLayoutState(flexy: HTMLElement): boolean {
    if (!isModernWatchLayout(flexy)) return false;
    let changed = false;

    if (flexy.getAttribute(HORIZONTAL_LAYOUT_ATTR) !== HORIZONTAL_LAYOUT_VALUE) {
        flexy.setAttribute(HORIZONTAL_LAYOUT_ATTR, HORIZONTAL_LAYOUT_VALUE);
        changed = true;
    }
    for (const [name, value] of MODERN_LAYOUT_PROPS) {
        if (setModernProp(flexy, name, value)) changed = true;
    }
    for (const name of MODERN_LAYOUT_ATTRS) {
        if (!flexy.hasAttribute(name)) continue;
        snapshotModernAttr(flexy, name);
        flexy.removeAttribute(name);
        changed = true;
    }

    const comments = flexy.querySelector<HTMLElement>("ytd-comments#comments");
    if (comments?.hasAttribute("hidden")) {
        if (!hiddenCommentsSnapshot || hiddenCommentsSnapshot.el !== comments) {
            hiddenCommentsSnapshot = { el: comments, hidden: true };
        }
        comments.removeAttribute("hidden");
        changed = true;
    }

    for (const panel of document.querySelectorAll<Element>(MODERN_PANEL_SELECTOR)) {
        if (panel.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN") continue;
        if (!panelVisibilitySnapshots.some((snap) => snap.el === panel)) {
            panelVisibilitySnapshots.push({ el: panel, value: panel.getAttribute("visibility") });
        }
        panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
        changed = true;
    }
    return changed;
}

/** Records a horizontal relocation with its destination and original position. */
function rememberHorizontalRelocation(node: Element, destination: Element): void {
    if (horizontalRelocated.some((entry) => entry.node === node)) return;
    const parent = node.parentElement;
    if (!parent) return;
    horizontalRelocated.push({ node, parent, next: node.nextSibling, destination });
}

/**
 * Restores horizontal relocations that this pass still owns.
 *
 * * If YouTube moved the node again (for example into `#below` after a resize), the pass
 *   leaves it where YouTube put it instead of fighting the native layout.
 *
 * @returns True when at least one node moved back.
 */
function restoreHorizontalRelocations(): boolean {
    let changed = false;
    for (const entry of [...horizontalRelocated].reverse()) {
        if (!entry.node.isConnected) continue;
        if (entry.node.parentElement !== entry.destination) continue;
        if (!entry.parent.isConnected) continue;
        const before = entry.next && entry.next.parentNode === entry.parent ? entry.next : null;
        entry.parent.insertBefore(entry.node, before);
        changed = true;
    }
    horizontalRelocated = [];
    return changed;
}

/**
 * Restores every property, attribute, comment flag and panel visibility the horizontal
 * pass changed, and removes the marker.
 *
 * @returns True when anything was restored.
 */
function restoreModernLayoutState(): boolean {
    let changed = false;
    for (const snap of [...modernPropSnapshots].reverse()) {
        if (!snap.el.isConnected) continue;
        const record = snap.el as unknown as Record<string, unknown>;
        try {
            if (!snap.hadOwn && Object.prototype.hasOwnProperty.call(record, snap.name)) {
                delete record[snap.name];
            } else {
                record[snap.name] = snap.value;
            }
            changed = true;
        } catch {
            try {
                record[snap.name] = snap.value;
                changed = true;
            } catch {
                // * A read-only YouTube accessor cannot be restored; leave it alone.
            }
        }
    }
    modernPropSnapshots = [];

    for (const snap of [...modernAttrSnapshots].reverse()) {
        if (!snap.el.isConnected) continue;
        if (snap.value === null) snap.el.removeAttribute(snap.name);
        else snap.el.setAttribute(snap.name, snap.value);
        changed = true;
    }
    modernAttrSnapshots = [];

    if (hiddenCommentsSnapshot?.el.isConnected) {
        hiddenCommentsSnapshot.el.toggleAttribute("hidden", hiddenCommentsSnapshot.hidden);
        changed = true;
    }
    hiddenCommentsSnapshot = null;

    for (const snap of [...panelVisibilitySnapshots].reverse()) {
        if (!snap.el.isConnected) continue;
        if (snap.value === null) snap.el.removeAttribute("visibility");
        else snap.el.setAttribute("visibility", snap.value);
        changed = true;
    }
    panelVisibilitySnapshots = [];

    for (const flexy of document.querySelectorAll<HTMLElement>("ytd-watch-flexy")) {
        if (flexy.getAttribute(HORIZONTAL_LAYOUT_ATTR) !== HORIZONTAL_LAYOUT_VALUE) continue;
        flexy.removeAttribute(HORIZONTAL_LAYOUT_ATTR);
        changed = true;
    }
    return changed;
}

/** Debounces the `resize` event YouTube needs to recalculate the player and column. */
function scheduleLayoutResize(): void {
    if (typeof window === "undefined") return;
    if (layoutResizeTimer) clearTimeout(layoutResizeTimer);
    layoutResizeTimer = setTimeout(() => {
        layoutResizeTimer = null;
        window.dispatchEvent(new Event("resize"));
    }, 50);
}

/** Cancels a pending layout resize. */
function clearLayoutResizeTimer(): void {
    if (!layoutResizeTimer) return;
    clearTimeout(layoutResizeTimer);
    layoutResizeTimer = null;
}

/**
 * Runs the `horizontal` DOM pass.
 *
 * * Two-column: `#related` returns to `#secondary-inner`; the new layout state is cleared.
 * * Single-column: YouTube's native composition wins, so the modern-state changes are
 *   reverted and nothing is moved.
 */
function relocateHorizontal(): void {
    const flexy = activeWatchFlexy() ?? document.querySelector<HTMLElement>("ytd-watch-flexy");
    if (!flexy) return;

    if (flexy.hasAttribute("is-single-column")) {
        const modern = restoreModernLayoutState();
        const relocations = restoreHorizontalRelocations();
        if (modern || relocations) scheduleLayoutResize();
        return;
    }

    let changed = false;
    const related = flexy.querySelector<HTMLElement>("#related");
    const secondaryInner = flexy.querySelector<HTMLElement>("#secondary-inner");
    if (related && secondaryInner && !secondaryInner.contains(related)) {
        rememberHorizontalRelocation(related, secondaryInner);
        secondaryInner.appendChild(related);
        changed = true;
    }
    if (clearModernLayoutState(flexy)) changed = true;
    if (changed) scheduleLayoutResize();
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: item-limit DOM pass — visible slot count + injected "show more"
// ─────────────────────────────────────────────────────────────────────────────

/** The recommendations subtree the limit works on. */
interface RecommendationsParts {
    renderer: HTMLElement;
    section: HTMLElement;
    contents: HTMLElement;
}

let activeItemSlice: WatchSecondarySettings | null = null;
let activeLocale = "en";
let limitSection: HTMLElement | null = null;
/** Highest slot count the user revealed in this video; survives YouTube's section re-renders. */
let revealedCount = 0;
/** True when a native continuation click produced no new items for this video. */
let exhausted = false;
/** Video identity the revealed count belongs to (reset on navigation). */
let activeVideoId: string | null = null;
/** True while a native load is being awaited; blocks repeated clicks. */
let morePending = false;
/** Pending growth poll after a native continuation click. */
let growthTimer: ReturnType<typeof setTimeout> | null = null;
let resizeHookAttached = false;
let limitResizeTimer: ReturnType<typeof setTimeout> | null = null;

/** Delay between two growth checks after a native continuation click. */
const GROWTH_POLL_MS = 250;
/** Maximum wait for YouTube to append the next page. */
const GROWTH_TIMEOUT_MS = 3000;

/**
 * Clamps the stored item count to the supported range.
 *
 * @param value - Stored value (untrusted).
 * @returns An integer in [WATCH_SECONDARY_ITEM_MIN, WATCH_SECONDARY_ITEM_MAX].
 */
function clampItemCount(value: unknown): number {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : WATCH_SECONDARY_ITEM_DEFAULT;
    return Math.min(WATCH_SECONDARY_ITEM_MAX, Math.max(WATCH_SECONDARY_ITEM_MIN, n));
}

/**
 * Resolves the effective item count for the current viewport.
 *
 * * `dynamic` reuses the startpage formula (`round(count × innerWidth / reference)`), so a
 *   narrower window shows proportionally fewer items; windows wider than the reference keep
 *   the configured count.
 *
 * @param s - The watchSecondary settings slice.
 * @returns The count to write to `displayed-items-count`.
 */
function resolveItemCount(s: WatchSecondarySettings): number {
    const base = clampItemCount(s.itemCount);
    if (s.itemCountMode !== "dynamic") return base;
    const rawRef = Number(s.itemBaseWidth);
    if (!Number.isFinite(rawRef) || rawRef <= 0) return base;
    const ref = Math.min(MAX_BASE_WIDTH, Math.max(MIN_BASE_WIDTH, rawRef));
    const width = typeof window !== "undefined" ? window.innerWidth : 0;
    return resolveDynamicColumns(base, ref, width);
}

/**
 * Resolves the recommendation renderer, its item section and the items container.
 *
 * @returns The three nodes, or null when the watch page has no recommendations.
 */
function recommendationsParts(): RecommendationsParts | null {
    const renderer = document.querySelector<HTMLElement>("ytd-watch-next-secondary-results-renderer");
    const section = renderer?.querySelector<HTMLElement>("ytd-item-section-renderer") ?? null;
    const contents = section?.querySelector<HTMLElement>("#contents") ?? null;
    if (!renderer || !section || !contents) return null;
    return { renderer, section, contents };
}

/**
 * Resolves the container YouTube keeps around the recommendations in every arrangement
 * (including the moved positions in `vertical` and `tabs`).
 *
 * @returns `#related`, or the renderer's parent as a fallback.
 */
function recommendationRoot(): HTMLElement | null {
    return document.querySelector<HTMLElement>("#related") ?? recommendationsParts()?.renderer.parentElement ?? null;
}

/** True when the element belongs to the comments surface (never hide those controls). */
function isCommentsControl(el: Element): boolean {
    return el.closest("ytd-comments, ytd-comment-thread-renderer") !== null;
}

/** True when the element is our own injected "show more" button. */
function isOwnMoreButton(el: Element): boolean {
    return el.matches(`button[${MORE_BUTTON_ATTR}]`);
}

/** Adds a node to the hide set unless it is our button or a comments control. */
function collectNativeMore(el: Element | null, marked: Set<HTMLElement>): void {
    if (!(el instanceof HTMLElement)) return;
    if (isOwnMoreButton(el) || isCommentsControl(el)) return;
    marked.add(el);
}

/**
 * Collects every native continuation control around the recommendations.
 *
 * * Tag-based first, then a positional sweep and a localized-label fallback. The sweep is
 *   what catches YouTube's newer continuation containers that are not one of the known custom
 *   elements (and continuations that live outside the item section / renderer).
 */
function nativeContinuationNodes(): HTMLElement[] {
    const parts = recommendationsParts();
    const related = recommendationRoot();
    if (!related) return [];
    const marked = new Set<HTMLElement>();
    const mark = (el: Element | null): void => collectNativeMore(el, marked);

    for (const el of related.querySelectorAll(CONTINUATION_TAGS)) mark(el);

    if (parts) {
        const { renderer, section, contents } = parts;
        // * Everything in the item section after the item list is a continuation/aux slot.
        for (let el = contents.nextElementSibling; el; el = el.nextElementSibling) mark(el);
        const items = renderer.querySelector<HTMLElement>("#items");
        // * YouTube sometimes puts the continuation next to the section inside #items.
        if (items) {
            for (let el = items.firstElementChild; el; el = el.nextElementSibling) {
                if (el !== section) mark(el);
            }
        }
        // * Renderer-level continuation slot and siblings of the renderer.
        for (let el = items?.nextElementSibling ?? null; el; el = el.nextElementSibling) mark(el);
        for (let el = renderer.nextElementSibling; el; el = el.nextElementSibling) mark(el);
    }

    // * After the vertical relocation #related lives inside the comments wrapper: a native
    //   continuation can be its sibling until the comments element.
    const comments =
        document.querySelector<HTMLElement>("ytd-comments#comments") ??
        document.querySelector<HTMLElement>("ytd-comments");
    if (related.parentElement && comments && comments.parentElement === related.parentElement) {
        for (let el = related.nextElementSibling; el && el !== comments; el = el.nextElementSibling) mark(el);
    }

    // * Last resort: find the localized show-more label and hide its continuation container.
    const label = (MORE_BUTTON_LABELS[activeLocale] ?? MORE_BUTTON_LABELS.en).toLowerCase();
    const roots = [related, related.parentElement].filter((root): root is HTMLElement => root !== null);
    for (const root of roots) {
        for (const button of root.querySelectorAll<HTMLElement>("button")) {
            if (isOwnMoreButton(button) || isCommentsControl(button)) continue;
            const text = `${button.getAttribute("aria-label") ?? ""} ${button.textContent ?? ""}`.toLowerCase();
            if (!text.includes(label)) continue;
            const container =
                button.closest<HTMLElement>(CONTINUATION_TAGS) ??
                button.closest<HTMLElement>('#button, #continuations, [class*="ontinuation"]');
            if (container) {
                mark(container);
                continue;
            }
            // * A full-width grid item without a video link is a continuation cell; hide the
            //   whole cell. Inside a real video item only hide the stray button.
            const gridItem = button.closest<HTMLElement>("#contents > *");
            if (gridItem && !gridItem.querySelector('a[href*="/watch"], a[href*="/shorts"]')) mark(gridItem);
            else mark(button);
        }
    }

    return [...marked];
}

/**
 * Resolves the native continuation button YouTube loads the next page with.
 *
 * @returns The button, or null when YouTube currently renders no continuation control.
 */
function nativeMoreButton(): HTMLElement | null {
    const related = recommendationRoot();
    const own = new Set(document.querySelectorAll(`button[${MORE_BUTTON_ATTR}]`));
    const isNative = (button: HTMLElement): boolean => !own.has(button) && !isCommentsControl(button);
    const label = (MORE_BUTTON_LABELS[activeLocale] ?? MORE_BUTTON_LABELS.en).toLowerCase();
    const matchesLabel = (button: HTMLElement): boolean => {
        const text = `${button.getAttribute("aria-label") ?? ""} ${button.textContent ?? ""}`.toLowerCase();
        return text.includes(label);
    };
    const structural: HTMLElement[] = [];

    // * Canonical loader first: hidden is fine, clicking still loads the next page.
    if (related) {
        for (const continuation of related.querySelectorAll<HTMLElement>(CONTINUATION_TAGS)) {
            for (const button of continuation.querySelectorAll<HTMLElement>("button")) {
                if (isNative(button)) structural.push(button);
            }
        }
    }
    // * Then any button inside a node the sweep marked.
    for (const node of nativeContinuationNodes()) {
        if (node.matches("button") && isNative(node)) structural.push(node);
        for (const button of node.querySelectorAll<HTMLElement>("button")) {
            if (isNative(button)) structural.push(button);
        }
    }
    const uniqueStructural = [...new Set(structural)];
    if (uniqueStructural.length > 0) {
        return uniqueStructural.find(matchesLabel) ?? uniqueStructural[0];
    }

    // * Last resort: label-only match for markup the sweep cannot classify.
    const labelMatches: HTMLElement[] = [];
    const roots = [related, related?.parentElement ?? null].filter((root): root is HTMLElement => root !== null);
    for (const root of roots) {
        for (const button of root.querySelectorAll<HTMLElement>("button")) {
            if (isNative(button) && matchesLabel(button)) labelMatches.push(button);
        }
    }
    const sectionButton = recommendationsParts()?.section.querySelector<HTMLElement>(`${CONTINUATION_TAGS} button`);
    if (sectionButton && isNative(sectionButton)) labelMatches.push(sectionButton);
    return [...new Set(labelMatches)][0] ?? null;
}

/** Marks every native continuation so the CSS hides it regardless of its parent/tag. */
function markNativeContinuations(): void {
    for (const el of nativeContinuationNodes()) el.setAttribute(NATIVE_MORE_ATTR, "");
}

/** Removes the hide marker from every continuation (restore / native single-column). */
function unmarkNativeContinuations(): void {
    document
        .querySelectorAll<HTMLElement>(`[${NATIVE_MORE_ATTR}]`)
        .forEach((el) => el.removeAttribute(NATIVE_MORE_ATTR));
}

/**
 * Resolves the identity of the current watch video.
 *
 * @returns YouTube's `video-id` attribute when present, otherwise the URL parameter.
 */
function videoIdentity(): string {
    return document.querySelector("ytd-watch-flexy")?.getAttribute("video-id") ?? currentVideoId();
}

/** Cancels a pending growth poll. */
function clearGrowthTimer(): void {
    if (growthTimer) {
        clearTimeout(growthTimer);
        growthTimer = null;
    }
}

/**
 * Records an attribute's current value before this feature overrides it.
 *
 * @param el - The element.
 * @param name - The attribute name.
 */
function snapshotAttr(el: Element, name: string): void {
    if (attrSnapshots.some((snap) => snap.el === el && snap.name === name)) return;
    attrSnapshots.push({ el, name, value: el.getAttribute(name) });
}

/**
 * Shows or hides the injected button for the section's current state.
 *
 * @param section - The recommendations item section.
 */
function refreshMoreButton(section: HTMLElement): void {
    const button = section.querySelector<HTMLButtonElement>(`button[${MORE_BUTTON_ATTR}]`);
    const contents = section.querySelector<HTMLElement>("#contents");
    if (!button || !contents) return;
    const current = Number(section.getAttribute(LIMIT_ATTR)) || 0;
    const hasHidden = contents.children.length > current;
    const hasContinuation = nativeMoreButton() !== null;
    button.hidden = exhausted || (!hasHidden && !hasContinuation);
}

/**
 * Ensures exactly one injected "show more" button exists below the recommendations.
 *
 * @param section - The recommendations item section.
 */
function ensureMoreButton(section: HTMLElement): void {
    let button = section.querySelector<HTMLButtonElement>(`button[${MORE_BUTTON_ATTR}]`);
    if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "yt-tweaks-secondary-more";
        button.setAttribute(MORE_BUTTON_ATTR, "");
        button.textContent = MORE_BUTTON_LABELS[activeLocale] ?? MORE_BUTTON_LABELS.en;
        button.setAttribute("aria-label", button.textContent);
        button.addEventListener("click", onMoreClick);
        section.appendChild(button);
    }
    // * Exactly one control, even when YouTube replaced the item section and the old button
    //   survived elsewhere in the recommendations subtree.
    document.querySelectorAll<HTMLButtonElement>(`button[${MORE_BUTTON_ATTR}]`).forEach((other) => {
        if (other !== button) other.remove();
    });
    refreshMoreButton(section);
}

/**
 * Writes the visible count to the current item section, marking a section YouTube just
 * re-created so the revealed count is not replaced by the configured target.
 *
 * @param count - Slot count to write.
 */
function applyCountToCurrentSection(count: number): void {
    const parts = recommendationsParts();
    if (!parts) return;
    const { renderer, section } = parts;
    if (section.getAttribute(LIMIT_MARKER) !== "1") {
        snapshotAttr(section, LIMIT_ATTR);
        snapshotAttr(renderer, LIMIT_RESULTS_ATTR);
        section.setAttribute(LIMIT_MARKER, "1");
        renderer.setAttribute(LIMIT_RESULTS_ATTR, "");
    }
    section.setAttribute(LIMIT_ATTR, String(count));
    limitSection = section;
    markNativeContinuations();
    ensureMoreButton(section);
}

/**
 * Waits for YouTube to append the next page after a continuation click.
 *
 * * Polling instead of one fixed delay: YouTube often replaces the item section, so the old
 *   node is not where the new count belongs.
 *
 * @param before - Loaded slot count before the click.
 * @param current - Visible count before the click.
 * @param step - Configured batch size.
 */
function waitForGrowth(before: number, current: number, step: number): void {
    let remainingChecks = Math.ceil(GROWTH_TIMEOUT_MS / GROWTH_POLL_MS);
    const poll = (): void => {
        growthTimer = null;
        const parts = recommendationsParts();
        const after = parts?.contents.children.length ?? before;
        if (after > before) {
            const next = Math.min(after, Math.max(current + step, revealedCount));
            revealedCount = next;
            morePending = false;
            applyCountToCurrentSection(next);
            return;
        }
        remainingChecks--;
        if (remainingChecks <= 0) {
            exhausted = true;
            revealedCount = current;
            morePending = false;
            applyCountToCurrentSection(current);
            return;
        }
        growthTimer = setTimeout(poll, GROWTH_POLL_MS);
    };
    growthTimer = setTimeout(poll, GROWTH_POLL_MS);
}

/**
 * Reveals the next batch, or asks YouTube for the next page when everything loaded is shown.
 *
 * @param event - The click event (never navigates).
 */
function onMoreClick(event: MouseEvent): void {
    event.preventDefault();
    if (morePending) return;
    const s = activeItemSlice;
    const parts = recommendationsParts();
    if (!s || !parts) return;
    const { section, contents } = parts;
    const current = Number(section.getAttribute(LIMIT_ATTR)) || 0;
    const loaded = contents.children.length;
    const step = resolveItemCount(s);
    if (loaded > current) {
        const next = Math.min(loaded, current + step);
        revealedCount = Math.max(revealedCount, next);
        section.setAttribute(LIMIT_ATTR, String(next));
        refreshMoreButton(section);
        return;
    }
    // * Every loaded slot is visible: the native continuation is hidden by our CSS, but its
    //   click still runs YouTube's own handler and loads the next page without auto-scroll.
    const native = nativeMoreButton();
    if (!native) {
        exhausted = true;
        refreshMoreButton(section);
        return;
    }
    // * Raise the count BEFORE clicking: YouTube may replace the section while loading, and
    //   a pass on the new section must apply the revealed count, not the configured target.
    revealedCount = Math.max(revealedCount, current + step);
    morePending = true;
    native.click();
    waitForGrowth(loaded, current, step);
}

/**
 * Applies the visible-slot limit to the recommendation section.
 *
 * * First pass snapshots the original attributes and writes the effective count (configured
 *   target or a higher count the user already revealed). Later passes only refresh the
 *   button, so a value raised via "show more" is never lowered. A resize re-writes the
 *   effective count (target when nothing was revealed, otherwise at least the revealed
 *   count).
 *
 * @param s - The watchSecondary settings slice.
 * @param isResize - True when triggered by the resize sync.
 */
function applyItemLimit(s: WatchSecondarySettings, isResize = false): void {
    const flexy = document.querySelector("ytd-watch-flexy");
    // * Below YouTube's breakpoint its own composition (and its own continuation) wins —
    //   except in the tab view, where our own pane and continuation button stay in control.
    if (flexy?.hasAttribute("is-single-column") && s.layoutMode !== "tabs") {
        unmarkNativeContinuations();
        document
            .querySelectorAll<HTMLButtonElement>(`button[${MORE_BUTTON_ATTR}]`)
            .forEach((button) => button.remove());
        limitSection = null;
        return;
    }
    const parts = recommendationsParts();
    if (!parts) return;
    const { renderer, section } = parts;
    const videoId = videoIdentity();
    const videoChanged = activeVideoId !== videoId;
    if (videoChanged) {
        activeVideoId = videoId;
        revealedCount = 0;
        exhausted = false;
        morePending = false;
        clearGrowthTimer();
    }
    const target = resolveItemCount(s);
    const effective = Math.max(target, revealedCount);
    if (section.getAttribute(LIMIT_MARKER) !== "1") {
        snapshotAttr(section, LIMIT_ATTR);
        snapshotAttr(renderer, LIMIT_RESULTS_ATTR);
        section.setAttribute(LIMIT_MARKER, "1");
        renderer.setAttribute(LIMIT_RESULTS_ATTR, "");
        section.setAttribute(LIMIT_ATTR, String(effective));
    } else if (isResize || videoChanged) {
        // * YouTube can reuse the section across videos: the marker survives, so the new
        //   video needs the reset count written explicitly.
        section.setAttribute(LIMIT_ATTR, String(effective));
    }
    markNativeContinuations();
    limitSection = section;
    ensureMoreButton(section);
}

/** Resize sync (debounced): rescales the item count and re-checks the single-column
 *  breakpoint so our button/markers and the horizontal layout reset never leak into
 *  YouTube's own layout. */
function onLimitResize(): void {
    if (!activeItemSlice) return;
    if (limitResizeTimer) clearTimeout(limitResizeTimer);
    limitResizeTimer = setTimeout(() => {
        limitResizeTimer = null;
        if (!activeItemSlice) return;
        runDomPass(true);
    }, 150);
}

/** Attaches the resize listener once (inert while no slice is active), like startpage-grid. */
function ensureResizeHook(): void {
    if (resizeHookAttached || typeof window === "undefined") return;
    window.addEventListener("resize", onLimitResize);
    resizeHookAttached = true;
}

/** Removes the injected button and our markers; attributes are restored by the shared pass. */
function restoreItemLimit(): void {
    clearGrowthTimer();
    morePending = false;
    unmarkNativeContinuations();
    document.querySelectorAll<HTMLButtonElement>(`button[${MORE_BUTTON_ATTR}]`).forEach((button) => button.remove());
    const section =
        limitSection ??
        document.querySelector<HTMLElement>("ytd-watch-next-secondary-results-renderer ytd-item-section-renderer");
    section?.removeAttribute(LIMIT_MARKER);
    limitSection = null;
    revealedCount = 0;
    exhausted = false;
    activeVideoId = null;
    if (limitResizeTimer) {
        clearTimeout(limitResizeTimer);
        limitResizeTimer = null;
    }
    // * Detach the resize listener — the kill-switch promises a clean state (KON-3).
    if (resizeHookAttached) {
        window.removeEventListener("resize", onLimitResize);
        resizeHookAttached = false;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: tab-view DOM pass — host, panes, rails, extras
// ─────────────────────────────────────────────────────────────────────────────

/** The three media nodes the tab view owns; extras may be absent. */
interface TabNodes {
    comments: HTMLElement | null;
    related: HTMLElement | null;
    chat: HTMLElement | null;
    playlist: HTMLElement | null;
}

let tabRelocated: RelocatedNode[] = [];
let tabsHost: HTMLElement | null = null;
let tabPanes = new Map<SecondaryTab, HTMLElement>();
let tabOrder: SecondaryTab[] = [];
let activeTab: SecondaryTab = "comments";
let lastTabVideoId: string | null = null;
let tabDiagnosticSignature: string | null = null;
let tabNudgeTimer: ReturnType<typeof setTimeout> | null = null;

/** Returns the core-side labels for the current locale (fallback: English). */
function tabLabels(): Record<SecondaryTab, string> {
    return TAB_LABELS[activeLocale] ?? TAB_LABELS.en;
}

/** Returns the rail/group labels for the current locale (fallback: English). */
function tabRailLabels(): { prev: string; next: string; group: string } {
    return TAB_RAIL_LABELS[activeLocale] ?? TAB_RAIL_LABELS.en;
}

/** Reads the current video id from the URL (empty string when unavailable). */
function currentVideoId(): string {
    try {
        return new URL(location.href).searchParams.get("v") ?? "";
    } catch {
        return "";
    }
}

/**
 * Resolves the active `ytd-watch-flexy`.
 *
 * * YouTube keeps the old watch page in the DOM after SPA navigation. A global query can
 *   therefore mount the tab host into a hidden cached tree while the visible page shows the
 *   native comments. Prefer the rendered, non-hidden element; fall back to the last one.
 */
function activeWatchFlexy(): HTMLElement | null {
    const flexies = Array.from(document.querySelectorAll<HTMLElement>("ytd-watch-flexy"));
    if (flexies.length === 0) return null;
    const visible = flexies.find(
        (el) => el.getClientRects().length > 0 && !el.hasAttribute("hidden") && !el.closest("[hidden]"),
    );
    const notHidden = flexies.find((el) => !el.hasAttribute("hidden") && !el.closest("[hidden]"));
    return visible ?? notHidden ?? flexies[flexies.length - 1];
}

/**
 * Resolves the comment, recommendation and extras nodes inside the active watch tree.
 *
 * * Scoping matters: the global id match can hit a cached, hidden watch page and produce an
 *   invisible tab host. A document-wide fallback is used only when no watch tree exists.
 */
function findTabNodes(): TabNodes {
    const watch = activeWatchFlexy();
    const root: ParentNode = watch ?? document;
    const playlists = Array.from(root.querySelectorAll<HTMLElement>("ytd-playlist-panel-renderer"));
    return {
        comments:
            root.querySelector<HTMLElement>("#below ytd-comments#comments") ??
            root.querySelector<HTMLElement>("ytd-comments#comments"),
        related:
            root.querySelector<HTMLElement>("#secondary-inner #related") ??
            root.querySelector<HTMLElement>("#below #related") ??
            root.querySelector<HTMLElement>("#related") ??
            root.querySelector<HTMLElement>("#secondary-inner ytd-watch-next-secondary-results-renderer") ??
            root.querySelector<HTMLElement>("#below ytd-watch-next-secondary-results-renderer") ??
            root.querySelector<HTMLElement>("ytd-watch-next-secondary-results-renderer"),
        chat: root.querySelector<HTMLElement>("#chat-container"),
        playlist: playlists.find(isAvailableExtra) ?? playlists[0] ?? null,
    };
}

/**
 * True when an extra panel is actually present for this video.
 *
 * * YouTube keeps a hidden, empty `ytd-playlist-panel-renderer` and an empty
 *   `#chat-container` around on ordinary videos. Treating those as extras would create a
 *   pointless third tab, so hidden/empty containers are ignored until they gain content
 *   (the observer then rebuilds the host).
 */
function isAvailableExtra(node: HTMLElement | null): node is HTMLElement {
    if (!node) return false;
    if (node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return false;
    return node.childElementCount > 0 || (node.textContent?.trim().length ?? 0) > 0;
}

/** Resolves the tab keys that currently have content, in fixed order. */
function desiredTabs(nodes: TabNodes, extrasMode: WatchSecondarySettings["extrasMode"]): SecondaryTab[] {
    const keys: SecondaryTab[] = [];
    if (nodes.comments) keys.push("comments");
    if (nodes.related) keys.push("recommendations");
    if (extrasMode === "tab" && (isAvailableExtra(nodes.chat) || isAvailableExtra(nodes.playlist))) {
        keys.push("extras");
    }
    return keys;
}

/** Records a node's original position before the tab view moves it. */
function rememberTabRelocation(node: Element): void {
    if (tabRelocated.some((entry) => entry.node === node)) return;
    const parent = node.parentElement;
    if (!parent) return;
    tabRelocated.push({ node, parent, next: node.nextSibling });
}

/**
 * Restores every tab-owned node to the recorded parent/sibling.
 *
 * ! Never leaves a node inside a host that is about to be removed. In YouTube's
 *   single-column state a recorded hidden `#secondary` parent is replaced by `#below`, so
 *   the node stays visible.
 */
function restoreTabRelocations(): void {
    for (const entry of [...tabRelocated].reverse()) {
        if (!entry.node.isConnected) continue;
        const owner = entry.parent.closest("ytd-watch-flexy");
        const below = owner?.querySelector<HTMLElement>("#below") ?? document.querySelector<HTMLElement>("#below");
        let parent = entry.parent;
        // * In the single-column state a recorded hidden `#secondary` parent would hide the
        //   node again; `#below` is the visible media container there.
        if (owner?.hasAttribute("is-single-column") && parent.closest("#secondary") && below) {
            parent = below;
        }
        if (!parent.isConnected) {
            parent = below ?? owner?.querySelector<HTMLElement>("#primary-inner") ?? document.body;
        }
        const before = entry.next && entry.next.parentNode === parent ? entry.next : null;
        parent.insertBefore(entry.node, before);
    }
    tabRelocated = [];
}

/** Clears the pending comment nudge timer. */
function stopTabNudge(): void {
    if (tabNudgeTimer) {
        clearTimeout(tabNudgeTimer);
        tabNudgeTimer = null;
    }
}

/** Removes every host/extras container after restoring every tab-owned node. */
function removeTabsHost(): void {
    stopTabNudge();
    restoreTabRelocations();
    document.querySelectorAll(`[${TABS_EXTRAS_ATTR}]`).forEach((node) => node.remove());
    document.querySelectorAll(`[${TABS_HOST_ATTR}]`).forEach((node) => node.remove());
    tabsHost = null;
    tabPanes = new Map();
    tabOrder = [];
}

/** Returns the live tab host in the active watch tree, if any. */
function getTabsHost(): HTMLElement | null {
    const watch = activeWatchFlexy();
    return (
        watch?.querySelector<HTMLElement>(`[${TABS_HOST_ATTR}]`) ??
        document.querySelector<HTMLElement>(`[${TABS_HOST_ATTR}]`)
    );
}

/** Moves a node into a target element, recording its original position first. */
function moveIntoPane(node: HTMLElement, target: HTMLElement): void {
    if (node.parentElement === target) return;
    rememberTabRelocation(node);
    target.appendChild(node);
}

/** Creates one tab pane section with its accessible name. */
function createTabPane(key: SecondaryTab): HTMLElement {
    const pane = document.createElement("section");
    pane.className = TABS_PANE_CLASS;
    pane.id = `yt-tweaks-tab-pane-${key}`;
    pane.setAttribute(TABS_PANE_ATTR, key);
    pane.setAttribute("role", "region");
    pane.setAttribute("aria-label", tabLabels()[key]);
    return pane;
}

/**
 * Creates a full-height edge rail button.
 *
 * * The chevron is DOM-built (Trusted-Types-safe): a stroked 20px SVG with the same
 *   viewBox and presentation attributes as the former markup string.
 */
function createTabRail(direction: "prev" | "next"): HTMLButtonElement {
    const rail = document.createElement("button");
    rail.type = "button";
    rail.className = TABS_RAIL_CLASS;
    rail.setAttribute(TABS_DIR_ATTR, direction);
    const path = direction === "prev" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6";
    rail.appendChild(createSvgIcon(path, { size: 20, strokeWidth: "2" }));
    return rail;
}

/** Resolves the active key after the available tabs changed, preferring the old position. */
function clampActiveTab(): SecondaryTab {
    const current = TAB_ORDER.indexOf(activeTab);
    const start = current >= 0 ? current : 0;
    for (let i = start; i >= 0; i--) {
        if (tabOrder.includes(TAB_ORDER[i])) return TAB_ORDER[i];
    }
    for (let i = start + 1; i < TAB_ORDER.length; i++) {
        if (tabOrder.includes(TAB_ORDER[i])) return TAB_ORDER[i];
    }
    return tabOrder[0] ?? "comments";
}

/**
 * Applies the active tab to the host CSS variable, pane reachability and rail state.
 *
 * @param announce - True only for a user-initiated switch; updates the hidden live region.
 */
function applyActiveTab(announce: boolean): void {
    if (!tabsHost || tabOrder.length === 0) return;
    if (!tabOrder.includes(activeTab)) activeTab = clampActiveTab();
    const index = tabOrder.indexOf(activeTab);
    const labels = tabLabels();
    const railLabels = tabRailLabels();

    tabsHost.style.setProperty("--yt-tweaks-tabs-index", String(index));
    tabsHost.setAttribute("data-active-tab", activeTab);
    tabsHost.setAttribute("aria-label", railLabels.group);

    for (const [key, pane] of tabPanes) {
        const active = key === activeTab;
        pane.setAttribute("aria-label", labels[key]);
        pane.toggleAttribute("inert", !active);
        if (active) pane.removeAttribute("aria-hidden");
        else pane.setAttribute("aria-hidden", "true");
    }

    const prev = tabsHost.querySelector<HTMLButtonElement>(`[${TABS_DIR_ATTR}="prev"]`);
    const next = tabsHost.querySelector<HTMLButtonElement>(`[${TABS_DIR_ATTR}="next"]`);
    if (prev) {
        prev.hidden = index <= 0;
        if (index > 0) {
            const label = `${railLabels.prev}: ${labels[tabOrder[index - 1]]}`;
            prev.setAttribute("aria-label", label);
            prev.title = label;
            prev.setAttribute("aria-controls", `yt-tweaks-tab-pane-${tabOrder[index - 1]}`);
        }
    }
    if (next) {
        next.hidden = index >= tabOrder.length - 1;
        if (index < tabOrder.length - 1) {
            const label = `${railLabels.next}: ${labels[tabOrder[index + 1]]}`;
            next.setAttribute("aria-label", label);
            next.title = label;
            next.setAttribute("aria-controls", `yt-tweaks-tab-pane-${tabOrder[index + 1]}`);
        }
    }

    // * Hiding the focused rail must not strand keyboard focus on an invisible button.
    const focused = document.activeElement;
    if (focused === prev && prev?.hidden && next && !next.hidden) next.focus();
    else if (focused === next && next?.hidden && prev && !prev.hidden) prev.focus();

    if (announce) {
        const live = tabsHost.querySelector<HTMLElement>(`.${TABS_LIVE_CLASS}`);
        if (live) live.textContent = labels[activeTab];
    }
}

/**
 * Switches the active tab by a relative step, clamped at both ends.
 *
 * @param delta - `-1` for previous, `1` for next.
 */
function moveActiveTab(delta: -1 | 1): void {
    const index = tabOrder.indexOf(activeTab);
    if (index < 0) return;
    const next = index + delta;
    if (next < 0 || next >= tabOrder.length) return;
    activeTab = tabOrder[next];
    applyActiveTab(true);
}

/**
 * Handles rail clicks (delegated on the host) plus a coordinate fallback for the rail strips.
 *
 * * YouTube CSS can hide or reposition the injected buttons. The reserved rail strips belong
 *   to the host itself, so a click there still switches even when the button is invisible.
 */
function onTabRailClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const rail = target?.closest<HTMLElement>(`[${TABS_DIR_ATTR}]`);
    if (rail) {
        event.preventDefault();
        moveActiveTab(rail.getAttribute(TABS_DIR_ATTR) === "prev" ? -1 : 1);
        return;
    }
    if (!tabsHost || target !== tabsHost || tabOrder.length < 2) return;

    const rect = tabsHost.getBoundingClientRect();
    if (rect.width <= 0) return;
    const railWidth = Number.parseFloat(getComputedStyle(tabsHost).getPropertyValue("--yt-tweaks-tabs-rail")) || 48;
    const x = event.clientX - rect.left;
    if (x > rect.width - railWidth) {
        event.preventDefault();
        moveActiveTab(1);
    } else if (x < railWidth) {
        event.preventDefault();
        moveActiveTab(-1);
    }
}

/** Handles arrow keys while focus is on the host or one of its rails. */
function onTabRailKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const target = event.target as Element | null;
    const host = event.currentTarget as HTMLElement;
    if (!target || !(target === host || target.closest(`[${TABS_DIR_ATTR}]`))) return;
    event.preventDefault();
    moveActiveTab(event.key === "ArrowLeft" ? -1 : 1);
}

/**
 * Nudges YouTube's comment continuation when the active comments pane nears its end.
 *
 * * The pane is an internal scroller; YouTube's window-based `iron-scroll-threshold` may not
 *   fire there. Clicking the rendered continuation button is the least fragile trigger.
 */
function onTabPaneScroll(event: Event): void {
    const pane = event.target as HTMLElement | null;
    if (!pane || !pane.classList.contains(TABS_PANE_CLASS)) return;
    if (pane.getAttribute(TABS_PANE_ATTR) !== activeTab || activeTab !== "comments") return;
    if (pane.scrollTop + pane.clientHeight < pane.scrollHeight - 200) return;
    if (tabNudgeTimer) return;
    tabNudgeTimer = setTimeout(() => {
        tabNudgeTimer = null;
        if (!pane.isConnected || pane.getAttribute(TABS_PANE_ATTR) !== activeTab) return;
        const candidates = Array.from(
            pane.querySelectorAll<HTMLButtonElement>("ytd-continuation-item-renderer button"),
        );
        // * Prefer the top-level comments continuation; reply continuations live inside a
        //   comment thread and must not be clicked just because the pane reached its end.
        const continuation = candidates.find((button) => !button.closest("ytd-comment-thread-renderer"));
        if (continuation && !continuation.hidden) continuation.click();
    }, 500);
}

/** Attaches the one-time delegated listeners to a freshly built host. */
function bindTabsHost(host: HTMLElement): void {
    if (host.getAttribute("data-tabs-bound") === "1") return;
    host.setAttribute("data-tabs-bound", "1");
    host.addEventListener("click", onTabRailClick);
    host.addEventListener("keydown", onTabRailKeydown);
    host.addEventListener("scroll", onTabPaneScroll, { capture: true, passive: true });
}

/** Moves the current nodes into the existing panes/extras container. */
function syncTabContent(host: HTMLElement, nodes: TabNodes, extrasMode: WatchSecondarySettings["extrasMode"]): void {
    const commentsPane = tabPanes.get("comments");
    const relatedPane = tabPanes.get("recommendations");
    if (nodes.comments && commentsPane) moveIntoPane(nodes.comments, commentsPane);
    if (nodes.related && relatedPane) moveIntoPane(nodes.related, relatedPane);

    const chat = isAvailableExtra(nodes.chat) ? nodes.chat : null;
    const playlist = isAvailableExtra(nodes.playlist) ? nodes.playlist : null;
    const above = document.querySelector<HTMLElement>(`[${TABS_EXTRAS_ATTR}]`);

    if (extrasMode === "tab") {
        const extrasPane = tabPanes.get("extras");
        if (extrasPane) {
            if (chat) moveIntoPane(chat, extrasPane);
            if (playlist) moveIntoPane(playlist, extrasPane);
        }
        if (above && above.childElementCount === 0) above.remove();
        return;
    }

    if (!chat && !playlist) {
        if (above && above.childElementCount === 0) above.remove();
        return;
    }
    let container = above;
    if (!container) {
        container = document.createElement("div");
        container.className = TABS_EXTRAS_CLASS;
        container.setAttribute(TABS_EXTRAS_ATTR, "");
    }
    const parent = host.parentElement;
    if (parent && (container.parentElement !== parent || container.nextElementSibling !== host)) {
        parent.insertBefore(container, host);
    }
    if (chat) moveIntoPane(chat, container);
    if (playlist) moveIntoPane(playlist, container);
}

/** Orders nodes by their document position (earlier first). */
function byDocumentOrder(a: HTMLElement, b: HTMLElement): number {
    if (a === b) return 0;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/** Finds the direct child of `container` that contains `node`, if any. */
function directChildContaining(container: HTMLElement, node: HTMLElement): HTMLElement | null {
    let current: HTMLElement = node;
    while (current.parentElement && current.parentElement !== container) current = current.parentElement;
    return current.parentElement === container ? current : null;
}

/**
 * Resolves a reference-safe place for the host: **after the metadata**, before the first
 * media block that follows it.
 *
 * * YouTube's single-column state keeps metadata, `#related` and `ytd-comments` inside one
 *   `#below` child box; inserting before `#below` would put the tabs above the metadata.
 *   Conversely, the old media-anchor could pass a nested comment node as `before` while its
 *   parent was the outer box — `insertBefore` then threw and the host never mounted.
 * * Every returned `before` is a direct child of the returned `parent` (or `null`).
 */
function tabInsertionPoint(nodes: TabNodes): { parent: HTMLElement; before: Node | null } | null {
    const watch = activeWatchFlexy();
    const primaryInner =
        watch?.querySelector<HTMLElement>("#primary-inner") ??
        (watch ? null : document.querySelector<HTMLElement>("#primary-inner"));
    const below =
        primaryInner?.querySelector<HTMLElement>("#below") ??
        watch?.querySelector<HTMLElement>("#below") ??
        (watch ? null : document.querySelector<HTMLElement>("#below"));
    const metadata =
        watch?.querySelector<HTMLElement>("ytd-watch-metadata") ??
        (watch ? null : document.querySelector<HTMLElement>("ytd-watch-metadata"));
    const inWatch = (node: HTMLElement | null): node is HTMLElement =>
        Boolean(node && (!watch || watch.contains(node)));

    if (metadata && inWatch(metadata)) {
        const container = below?.contains(metadata)
            ? below
            : primaryInner?.contains(metadata)
              ? primaryInner
              : metadata.parentElement;
        if (container) {
            // * Plain two-column state: metadata is a direct #primary-inner child and #below
            //   follows it; the host belongs directly before #below.
            if (
                container === primaryInner &&
                below &&
                below.parentElement === primaryInner &&
                metadata.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING
            ) {
                return { parent: primaryInner, before: below };
            }

            const block = directChildContaining(container, metadata) ?? metadata;
            if (block.parentElement === container) {
                const media = [nodes.related, nodes.comments]
                    .filter((node): node is HTMLElement => inWatch(node) && block.contains(node))
                    .sort(byDocumentOrder);
                const following = media.filter(
                    (node) => metadata.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING,
                );
                const first = following[0];
                if (first) {
                    const direct = directChildContaining(block, first);
                    if (direct) return { parent: block, before: direct };
                }
                return { parent: container, before: block.nextSibling };
            }

            // * Last resort that is still after the metadata and reference-safe.
            if (metadata.parentElement) {
                return { parent: metadata.parentElement, before: metadata.nextSibling };
            }
        }
    }

    // * No metadata (or not in the active tree): anchor on the first media block instead.
    const media = [nodes.related, nodes.comments].filter(inWatch).sort(byDocumentOrder);
    const first = media[0];
    if (first) {
        const container = below?.contains(first)
            ? below
            : primaryInner?.contains(first)
              ? primaryInner
              : first.parentElement;
        if (container) {
            const block = directChildContaining(container, first);
            if (block) return { parent: container, before: block };
            return { parent: first.parentElement ?? container, before: first };
        }
    }

    const parent = primaryInner ?? below?.parentElement ?? null;
    if (!parent) return null;
    return { parent, before: below && below.parentElement === parent ? below : null };
}

/** Builds a new tab host with one pane per available key. */
function buildTabHost(nodes: TabNodes, keys: SecondaryTab[], extrasMode: WatchSecondarySettings["extrasMode"]): void {
    const insertion = tabInsertionPoint(nodes);
    if (!insertion) return;

    const host = document.createElement("div");
    host.className = TABS_HOST_CLASS;
    host.setAttribute(TABS_HOST_ATTR, "");
    host.setAttribute("role", "group");
    host.setAttribute("data-tabs-signature", keys.join(","));
    host.style.setProperty("--yt-tweaks-tabs-count", String(keys.length));

    const viewport = document.createElement("div");
    viewport.className = TABS_VIEWPORT_CLASS;
    const track = document.createElement("div");
    track.className = TABS_TRACK_CLASS;
    viewport.appendChild(track);
    host.appendChild(viewport);

    tabOrder = keys;
    tabPanes = new Map();
    for (const key of keys) {
        const pane = createTabPane(key);
        tabPanes.set(key, pane);
        track.appendChild(pane);
    }

    const prev = createTabRail("prev");
    const next = createTabRail("next");
    const live = document.createElement("div");
    live.className = TABS_LIVE_CLASS;
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    host.append(prev, next, live);

    let before = insertion.before;
    if (before && before.parentNode !== insertion.parent) {
        // * Defensive: a stale sibling reference must never abort the whole run pass.
        log.debug(SCOPES.RUN, "watch-secondary tabs: invalid insertion reference", {
            videoId: currentVideoId(),
            parent: insertion.parent.id || insertion.parent.className,
        });
        before = null;
    }
    insertion.parent.insertBefore(host, before);

    const watch = activeWatchFlexy();
    if (watch && !watch.contains(host)) {
        // * The host landed in a cached/stale watch tree. Move it to the active one.
        host.remove();
        const fallbackParent =
            watch.querySelector<HTMLElement>("#primary-inner") ?? watch.querySelector<HTMLElement>("#below");
        if (!fallbackParent) {
            log.debug(SCOPES.RUN, "watch-secondary tabs: no active mount parent", {
                videoId: currentVideoId(),
            });
            return;
        }
        fallbackParent.appendChild(host);
        log.debug(SCOPES.RUN, "watch-secondary tabs: host moved to active watch tree", {
            videoId: currentVideoId(),
            parent: fallbackParent.id || fallbackParent.className,
        });
    }
    if (!host.isConnected) {
        log.debug(SCOPES.RUN, "watch-secondary tabs: host not connected after mount", {
            videoId: currentVideoId(),
        });
        return;
    }

    tabsHost = host;
    bindTabsHost(host);
    syncTabContent(host, nodes, extrasMode);
    applyActiveTab(false);
}

/** Moves re-created nodes into an existing host and refreshes its labels/state. */
function updateTabHost(host: HTMLElement, nodes: TabNodes, extrasMode: WatchSecondarySettings["extrasMode"]): void {
    const track = host.querySelector<HTMLElement>(`.${TABS_TRACK_CLASS}`);
    if (!track) return;
    const panes = new Map<SecondaryTab, HTMLElement>();
    track.querySelectorAll<HTMLElement>(`[${TABS_PANE_ATTR}]`).forEach((pane) => {
        const key = pane.getAttribute(TABS_PANE_ATTR);
        if (key === "comments" || key === "recommendations" || key === "extras") panes.set(key, pane);
    });
    const expected = desiredTabs(nodes, extrasMode);
    if (expected.length !== panes.size || expected.some((key) => !panes.has(key))) {
        removeTabsHost();
        buildTabHost(nodes, expected, extrasMode);
        return;
    }
    tabsHost = host;
    tabPanes = panes;
    tabOrder = Array.from(panes.keys());
    bindTabsHost(host);
    syncTabContent(host, nodes, extrasMode);
    applyActiveTab(false);
}

/**
 * Runs the tab-view pass: resets to comments on a new video, rebuilds on tab-set changes,
 * otherwise just re-homes re-created nodes.
 */
function runTabView(s: WatchSecondarySettings): void {
    const videoId = currentVideoId();
    const videoChanged = videoId !== lastTabVideoId;
    if (videoChanged) {
        lastTabVideoId = videoId;
        activeTab = "comments";
    }

    const nodes = findTabNodes();
    const keys = desiredTabs(nodes, s.extrasMode);
    if (keys.length < 2) {
        const diagnostic = [videoId, keys.join(","), Boolean(nodes.comments), Boolean(nodes.related)].join("|");
        if (diagnostic !== tabDiagnosticSignature) {
            tabDiagnosticSignature = diagnostic;
            log.debug(SCOPES.RUN, "watch-secondary tabs: fewer than two panes", {
                videoId,
                keys,
                comments: Boolean(nodes.comments),
                related: Boolean(nodes.related),
                extras: isAvailableExtra(nodes.chat) || isAvailableExtra(nodes.playlist),
                activeWatch: Boolean(activeWatchFlexy()),
            });
        }
    }
    if (keys.length === 0) {
        removeTabsHost();
        return;
    }

    const signature = keys.join(",");
    const host = getTabsHost();
    if (videoChanged || !host || host.getAttribute("data-tabs-signature") !== signature) {
        removeTabsHost();
        buildTabHost(nodes, keys, s.extrasMode);
    } else {
        updateTabHost(host, nodes, s.extrasMode);
    }
    applyGridView();
}

/** Runs the DOM passes for the active slice (relocation/tab host + item limit). */
function runDomPass(isResize = false): void {
    const s = activeItemSlice;
    if (!s) return;
    if (s.layoutMode === "horizontal") {
        relocateHorizontal();
        return;
    }
    if (s.layoutMode === "vertical") {
        relocateVertical();
        applyItemLimit(s, isResize);
        return;
    }
    if (s.layoutMode === "tabs") {
        runTabView(s);
        applyItemLimit(s, isResize);
    }
}

/** Schedules one relocation pass, coalescing burst mutations. */
function scheduleRelocate(): void {
    if (reapplyTimer) return;
    reapplyTimer = setTimeout(() => {
        reapplyTimer = null;
        runDomPass();
    }, 80);
}

/**
 * Watches the containers YouTube re-parents nodes in, so a resize or a data refresh cannot
 * silently undo the vertical composition.
 */
function startLayoutObserver(): void {
    const watch = activeWatchFlexy();
    // * When a watch tree exists, never observe a cached tree's #columns.
    const columns = watch
        ? watch.querySelector<HTMLElement>("#columns")
        : document.querySelector<HTMLElement>("#columns");
    // * The modern layout sets attributes/properties on the renderer itself, so the watch
    //   tree (not only #columns) must be observed.
    const root = watch ?? columns;
    if (!root) return;
    if (layoutObserver && layoutObserverRoot === root) return;
    // * The active watch tree can be replaced on SPA navigation; observe the new root.
    layoutObserver?.disconnect();
    layoutObserverRoot = root;
    const relevantIds = new Set([
        "related",
        "comments",
        "playlist",
        "chat-container",
        "secondary-inner",
        "primary-inner",
        "below",
        SPLIT_SCROLL_SPACER_ID,
    ]);
    /** True when a mutated node owns one of the watched containers. */
    const isRelevantNode = (node: Node): boolean =>
        node instanceof Element &&
        (relevantIds.has(node.id) || node.hasAttribute(TABS_HOST_ATTR) || node.hasAttribute(TABS_EXTRAS_ATTR));

    layoutObserver = new MutationObserver((records) => {
        let relevant = false;
        for (const record of records) {
            // * Attribute writes are already filtered to the grid-view and modern-layout
            //   attribute sets by the observer.
            if (record.type === "attributes") {
                relevant = true;
                break;
            }
            // * Loop instead of Array.from(...)+spread: comment streams fire hundreds of
            //   records per burst, each allocation added GC pressure for no benefit.
            if (isRelevantNode(record.target)) {
                relevant = true;
                break;
            }
            for (const node of record.addedNodes) {
                if (isRelevantNode(node)) {
                    relevant = true;
                    break;
                }
            }
            if (relevant) break;
            for (const node of record.removedNodes) {
                if (isRelevantNode(node)) {
                    relevant = true;
                    break;
                }
            }
            if (relevant) break;
        }
        if (relevant) scheduleRelocate();
    });
    layoutObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [...GRID_ATTRS.map(([name]) => name), ...MODERN_LAYOUT_ATTRS, ...COLUMN_STATE_ATTRS],
    });
}

/**
 * Runs the DOM passes (idempotent) and keeps them applied.
 *
 * @param ctx - Current page context; `horizontal` now also runs a DOM pass for the modern
 *   split-scroll/fixed-panel layout.
 */
function watchSecondaryRun(ctx: PageCtx): void {
    const s = ctx.settings.watchSecondary;
    activeLocale = ctx.locale;
    activeItemSlice = null;
    // * `dynamic` is YouTube-native: CSS keeps only the explicit gutter rules, and there is
    //   no width/item-limit DOM work to observe. The off path is reconciling — any state from a
    //   previous mode (relocations, tabs host, item-limit markers, modern-layout overrides) must
    //   be undone, otherwise switching back to `dynamic`/disabled leaves the DOM mutated.
    if (!s.enabled || s.layoutMode === "dynamic") {
        restoreWatchSecondaryDom();
        return;
    }
    activeItemSlice = s;
    runDomPass();
    startLayoutObserver();
    ensureResizeHook();
}

/** Undoes every DOM change (relocations, injected button, attributes) and stops observing. */
function restoreWatchSecondaryDom(): void {
    if (reapplyTimer) {
        clearTimeout(reapplyTimer);
        reapplyTimer = null;
    }
    clearLayoutResizeTimer();
    layoutObserver?.disconnect();
    layoutObserver = null;
    layoutObserverRoot = null;
    activeItemSlice = null;
    // * Split markers are CSS-only state; they must disappear with the relocations so the
    //   stacked grid cannot survive a mode switch or section disable.
    clearVerticalSplitMarkers(document);
    unhandledSecondarySignature = null;
    // * Horizontal-owned state is separate from the vertical relocations: it must also be
    //   undone in YouTube's single-column state, where the early return below applies.
    const modernRestored = restoreModernLayoutState();
    const horizontalRestored = restoreHorizontalRelocations();
    // * Tab-owned nodes are always moved out before their host disappears, including in
    //   YouTube's single-column state; the restore uses the recorded parent/sibling.
    removeTabsHost();
    activeTab = "comments";
    lastTabVideoId = null;
    tabDiagnosticSignature = null;
    // * Grid/item-limit attributes are restored in both layout states: the tab view sets
    //   them even where YouTube's single-column state is active.
    restoreGridView();
    // * In YouTube's single-column state the vertical pass deliberately leaves nodes where
    //   YouTube put them; moving them back into the hidden `#secondary` would hide them.
    const flexy = activeWatchFlexy();
    if (flexy?.hasAttribute("is-single-column")) {
        relocated = [];
        restoreItemLimit();
        if (modernRestored || horizontalRestored) requestLayoutRefresh();
        return;
    }
    // * Restore in move order, not reverse: the playlist is recorded after the chat node
    //   and shares its original next sibling (`#related`). Forward restore keeps the
    //   original sibling order; reversing it would append the playlist before the chat.
    for (const entry of relocated) {
        if (!entry.parent.isConnected) continue;
        const before = entry.next && entry.next.parentNode === entry.parent ? entry.next : null;
        entry.parent.insertBefore(entry.node, before);
    }
    relocated = [];
    restoreItemLimit();
    if (modernRestored || horizontalRestored) requestLayoutRefresh();
}

/**
 * Watch-secondary feature: controls the arrangement, width and recommendation count of the
 * watch page's right-hand column.
 *
 * * `/watch` owns the column; `/embed/<id>` only receives the optional body inset.
 * * Arrangement pins a native state (`dynamic` = responsive, `vertical` = stacked,
 *   `horizontal` = two columns) or builds a tab host (`tabs`); the width only applies to
 *   the column layouts.
 * * Absolute width with a real unit: `px` fixed, `rem` root-font-relative, `vw`
 *   viewport-relative. `0` hides the column; there is no upper limit.
 * * `enforce` + `extraWidth` control the page gutters independently of the arrangement:
 *   the `#columns` cap grows by the stored length and the native 24px side gutters shrink
 *   by half of it (clamped at 0). The theater player stays full-bleed because only
 *   `#columns` (below the player) is touched. `/embed/<id>` gets the same reduced 24px
 *   inset on its `body`, which owns the player box.
 * * The item count sets YouTube's own `displayed-items-count` (visible slots, auto-load
 *   suppressed) and injects exactly one show-more button in YouTube's native continuation
 *   style, because the continuation type is data-driven. Native continuations are hidden via
 *   `#related` + a per-element marker; a per-video revealed count survives YouTube's
 *   item-section re-renders. `itemCountMode` scales the count with the viewport when desired.
 * ~ DECISION-LOG: separate feature/settings group instead of extending watch-page — the
 *   column override is orthogonal to the metadata/action-button tweaks. The unit is stored
 *   with the number (design-contracts.md), so CSS emits the user's chosen unit instead of converting
 *   to a snapshot px value. Variable + explicit element override (same belt-and-braces
 *   pattern as guide-styling) keeps YT's layout math and the rendered column in sync.
 * ~ DECISION-LOG: `horizontal` is no longer CSS-only. It still pins the row with CSS, but
 *   also runs an idempotent DOM pass for YouTube's newer split-scroll/fixed-panel state
 *   (spacer/side-rail reset + `#related` relocation). The pass is scoped to the two-column
 *   state and restored on mode change/disable; below YouTube's breakpoint its native
 *   single-column composition still wins. `dynamic` is YouTube-native: no width, no item
 *   limit, no DOM pass. `vertical` runs the DOM pass that reproduces YouTube's own
 *   single-column relocation of `#related` and `#chat-container` into `#below` — the native
 *   order (description, recommendations, comments) cannot be produced by CSS because the
 *   nodes live in different parents. A forced `flexy` attribute would belong to YouTube's
 *   JS and be reset on resize, so the pass observes the containers instead.
 */
export const watchSecondaryFeature: Feature = {
    id: "watch-secondary",
    settingsPath: "watchSecondary",
    pages: {
        watch: { css: watchSecondaryCss, run: watchSecondaryRun, restore: restoreWatchSecondaryDom },
        embed: { css: watchEmbedCss },
    },
    liveApplyKeys: [
        "watchSecondary.enabled",
        "watchSecondary.layoutMode",
        "watchSecondary.width",
        "watchSecondary.widthUnit",
        "watchSecondary.itemCount",
        "watchSecondary.itemCountMode",
        "watchSecondary.itemBaseWidth",
        "watchSecondary.extrasMode",
        "watchSecondary.enforce",
        "watchSecondary.extraWidth",
        "watchSecondary.extraWidthUnit",
    ],
    validate: validateWatchSecondary,
};

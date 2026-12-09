import log, { LOG_LEVELS, SCOPES, toErrorInfo, type SettingsLogLevel } from "./log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Constants — default settings + persistence
// ─────────────────────────────────────────────────────────────────────────────

/** GM storage key for the persisted settings JSON. */
export const SETTINGS_KEY = "ytTweaksSettings";
/** GM storage key for the persisted panel UI state (active category + scroll position). */
export const PANEL_UI_KEY = "ytTweaksPanelUi";
/** GM storage key for the palette visit history (recent + most-used groups). */
export const PALETTE_HISTORY_KEY = "ytTweaksPaletteHistory";

/** Lower bound of the persisted autosave debounce (`gui.autosaveDelayMs`). */
export const AUTOSAVE_DELAY_MIN = 250;
/** Upper bound of the persisted autosave debounce (`gui.autosaveDelayMs`). */
export const AUTOSAVE_DELAY_MAX = 30000;
/** Shipped autosave debounce (ms) — the "normal" speed step. */
export const AUTOSAVE_DELAY_DEFAULT = 2000;

/**
 * Dot-paths of dynamic boolean record maps (arbitrary keys → boolean).
 *
 * ! The schema-driven merge (mergeWithDefaults) only copies keys that already exist
 *   in the defaults. These maps default to `{}`, so their saved keys (guide entry/group hide
 *   flags) would be dropped on every load/import without the explicit pass in
 *   mergeDynamicBooleanMaps() — the guide sidebar reappears after a reload.
 */
const DYNAMIC_BOOLEAN_MAP_PATHS: readonly string[] = ["guide.entries.hidden", "guide.entries.groups.hidden"];

/**
 * Display unit for the rem steppers (design-contracts.md).
 *
 * * Storage stays canonical in `rem`; `"px"` is a display-only notation (1 rem = 10 px in
 *   YouTube's page context), so switching never changes the rendered spacing.
 */
export type SpacingUnit = "rem" | "px";

/** Avatar (channel icon) styling settings for grid items. */
export interface AvatarSettings {
    enabled: boolean;
    hide: boolean;
    size: "xsmall" | "small" | "medium" | "large" | "xlarge";
    /** Right margin after the avatar in rem (numeric; the panel renders the unit). */
    margin: number;
    /** Unit the panel uses to display `margin` (storage stays rem). */
    marginUnit: SpacingUnit;
}

/** How the 3-dot button is shown. `hover` reveals it on card hover and keyboard focus. */
export type MenuButtonVisibility = "visible" | "hidden" | "hover";

/** Dot arrangement of the 3-dot glyph. */
export type MenuButtonArrangement = "vertical" | "horizontal";

/** Vertical placement inside the metadata row. */
export type MenuButtonPosition = "top" | "bottom";

/** `default` keeps YouTube's native 36px button (no size rule). */
export type MenuButtonSize = "default" | "xsmall" | "small" | "medium" | "large" | "xlarge";

/** Menu button (3-dot "more actions") styling settings for modern video lockups. */
export interface MenuButtonSettings {
    enabled: boolean;
    visibility: MenuButtonVisibility;
    size: MenuButtonSize;
    arrangement: MenuButtonArrangement;
    position: MenuButtonPosition;
    /** Keep the button footprint reserved in the text row, independent of visibility. */
    reserveSpace: boolean;
}

/** Masthead (topbar) settings — buttons, search bar, notifications, custom shortcuts. */
export interface MastheadSettings {
    // * Per-segment gates (design-contracts.md). Each section header toggle owns one of these and the
    //   feature applies only that segment's settings while its gate is on.
    leftEnabled: boolean;
    searchEnabled: boolean;
    rightEnabled: boolean;
    buttonsEnabled: boolean;
    stylingEnabled: boolean;
    hideCreateButton: boolean;
    hideMicButton: boolean;
    // * Hide the search button (arose from the old searchButton enum due to migration).
    hideSearchButton: boolean;
    searchWidthPct: number;
    hideNotification: "default" | "always" | "empty";
    // * The hamburger moved to `guide.launcher` (guide domain). Legacy saves are migrated
    //   by migrateLegacySettings; this interface no longer carries the key.
    // * YouTube logo presentation: "default" (full logo), "no-country" (full wordmark without
    //   the country code), "logo-only" (play icon without wordmark/country code; the anchor
    //   keeps its native position and padding, only the logo host is clipped to 30px),
    //   "logo-only-muted" (same geometry as "logo-only", but the icon field uses the primary
    //   text color — the same weight as the custom masthead icons — and the play triangle the
    //   page background; static, theme-adaptive, no red),
    //   "custom-home" (native logo replaced by the custom home button), "hide" (whole
    //   link/button hidden so no invisible tab stop remains).
    logoMode: "default" | "no-country" | "logo-only" | "logo-only-muted" | "custom-home" | "hide";
    // * Custom buttons — per button: "none" (off) | "left" (next to logo) | "right" (next to Create)
    historyButton: "none" | "left" | "right";
    subscriptionsButton: "none" | "left" | "right";
    playlistsButton: "none" | "left" | "right";
    watchLaterButton: "none" | "left" | "right";
    likedVideosButton: "none" | "left" | "right";
    myVideosButton: "none" | "left" | "right";
    downloadsButton: "none" | "left" | "right";
    // * Settings button — analogous to the custom buttons, opens the settings panel (no SPA nav).
    settingsButton: "none" | "left" | "right";
    // * Button order — array of button keys in display order (drag-and-drop in the GUI).
    //   Missing keys are appended, unknown keys ignored (robust against settings migration).
    buttonOrder: string[];
    // * Spacing in rem (numeric; the panel renders the unit) — distance logo→left buttons,
    //   between buttons, and between the right buttons and the YT bar.
    logoSpacing: number;
    buttonSpacing: number;
    rightSpacing: number;
    // * Display unit of the three spacing steppers (storage stays rem; design-contracts.md).
    logoSpacingUnit: SpacingUnit;
    buttonSpacingUnit: SpacingUnit;
    rightSpacingUnit: SpacingUnit;
    leftBarAlign: "logo" | "center" | "search";
    rightBarAlign: "search" | "center" | "buttons";
    // * Hover opacity: idle opacity of the entire top row (0-100%). <100 = subdued, on hover/focus → 100%.
    toprowOpacityIdle: number;
    // * Animation speed of the opacity transition in ms. 0 = instant (transition: none).
    toprowAnimSpeed: number;
}

/** Segment gate keys inside `styling.masthead` (design-contracts.md) — one per menubar section. */
export const MASTHEAD_SEGMENT_GATES = [
    "leftEnabled",
    "searchEnabled",
    "rightEnabled",
    "buttonsEnabled",
    "stylingEnabled",
] as const;

/** Numeric bounds for the video-item typography steppers (design-contracts.md). */
export const TITLE_SIZE_MIN = 0.8;
export const TITLE_SIZE_MAX = 2.5;
export const TITLE_SIZE_STEP = 0.05;
export const META_SIZE_MIN = 0.7;
export const META_SIZE_MAX = 2.0;
export const META_SIZE_STEP = 0.05;
export const META_SPACING_MIN = 0;
export const META_SPACING_MAX = 3.0;
export const META_SPACING_STEP = 0.05;
/** Title line-height / font-size ratio — rounded to 0.05rem when emitting CSS. */
export const TITLE_LINE_HEIGHT_RATIO = 1.37;

/**
 * Grid-item metadata styling settings (title + meta typography, avatar, menu, masthead).
 *
 * Typography hardening (ADR 0006 / design-contracts.md): font-size is a numeric rem value; line-height
 * stays COUPLED and derived in grid-styling (`fontSize × 1.37` for titles, `fontSize` for meta),
 * so the line-clamp / min-height-calc invariants cannot be broken by a numeric stepper. Margins
 * are removed entirely (asymmetric left/right margins made center-align look off);
 * `metaSpacing` (padding-top) is a numeric rem value.
 */
export interface StylingSettings {
    enabled: boolean;
    // * Typography font sizes in rem (numeric; line-height derived by grid-styling).
    titleSize: number;
    metaSize: number;
    // * Meta spacing above (padding-top) in rem.
    metaSpacing: number;
    // * Display units of the three typography steppers (storage stays rem; design-contracts.md).
    titleSizeUnit: SpacingUnit;
    metaSizeUnit: SpacingUnit;
    metaSpacingUnit: SpacingUnit;
    titleMaxLines: string;
    titleAlign: "start" | "center" | "end" | "justify";
    metaAlign: "left" | "center" | "right" | "block";
    // * Meta line layout: "mixed" = adaptive single line — names + views + date stay in ONE
    //   row while they fit, otherwise views+date move to a dedicated line 2 (measured break
    //   pass); "split" = ALWAYS two lines (names in line 1, views+date in line 2).
    metaLayout: "mixed" | "split";
    // * Views<->date gap in line 2 (active whenever a row is split, adaptive or always): 3-step
    //   enum (ADR 0006).
    metaStatsGap: "tight" | "normal" | "relaxed";
    avatar: AvatarSettings;
    menuButton: MenuButtonSettings;
    masthead: MastheadSettings;
    // * Force equal height: reserve max-lines worth of title space so all items in a row are
    //   equally tall regardless of actual title length (1-line vs 3-line titles).
    forceEqualHeight: boolean;
}

/** Off sentinel for `views.decimals`: no shortening (the raw text stays untouched). */
export const VIEWS_DECIMALS_OFF = -1;

/** All selectable `views.decimals` values in display order; `-1` is the off state. */
export const VIEWS_DECIMALS_VALUES = [VIEWS_DECIMALS_OFF, 0, 1, 2] as const;

/** Selectable decimal count for shortened view counts, or the off sentinel. */
export type ViewsDecimals = (typeof VIEWS_DECIMALS_VALUES)[number];

/** View-count formatting policy (rounding mode, decimals, unit suffixes). */
export interface ViewsSettings {
    roundMode: "round" | "truncate";
    decimals: ViewsDecimals;
    suffixes: { k: string; M: string; B: string; T: string };
}

/**
 * Gap between a semantic value and its unit (`<value><unit>`), e.g. "9" and "Stunden".
 *
 * `none` = no separator, `whitespace` = one literal space, `custom` = an exact pixel gap
 * from `viewsGapPx`/`dateGapPx` (unit wrapped in a marker span; see text.ts +
 * features/unit-gap.ts). design-contracts.md.
 */
export type UnitGap = "none" | "whitespace" | "custom";

/** All selectable unit gaps, in display order. */
export const UNIT_GAP_VALUES: readonly UnitGap[] = ["none", "whitespace", "custom"];

/** Bounds/default for the custom gap pixel stepper (design-contracts.md). */
export const UNIT_GAP_PX_MIN = 1;
export const UNIT_GAP_PX_MAX = 32;
export const UNIT_GAP_PX_DEFAULT = 4;

/** Views-count icon policy: YouTube's normal icon, the custom eye icon, or no icon. */
export type ViewsIconMode = "standard" | "auge" | "hidden";

/** All selectable views-icon modes, in display order. */
export const VIEWS_ICON_MODES: readonly ViewsIconMode[] = ["standard", "auge", "hidden"];

/** Text-shortening settings (view counts + relative dates + meta icons). */
export interface TextShortenSettings {
    shortenDate: boolean;
    // * Views word policy: "none" = number only (the icon carries the meaning), "locale" = number +
    //   locale-dependent word (de "Aufrufe", en "views"). Replaces the old free-text viewsText field.
    viewsWordMode: "none" | "locale";
    // * Gap between the formatted number (incl. magnitude suffix) and the locale word.
    //   Only effective with viewsWordMode:"locale". `viewsGapPx` drives the `custom` mode.
    viewsGap: UnitGap;
    viewsGapPx: number;
    // * Views icon policy: "standard" leaves YouTube's own icon untouched, "auge" renders the
    //   custom eye and displaces the native leading icon, "hidden" shows no icon at all
    //   (native leading icon suppressed). The date icon stays a boolean.
    //   Meta icons are ::before boxes via mask-image (pure CSS); sizeEm applies to both icons
    //   (one shared size, consistent line height).
    icons: { viewsIcon: ViewsIconMode; dateIcon: boolean; sizeEm: number };
    views: ViewsSettings;
    // * Gap between the date count and its unit abbreviation. `dateGapPx` drives `custom`.
    dateGap: UnitGap;
    dateGapPx: number;
    // * Per-unit abbreviations. `*Plural` is optional: empty → fall back to the singular.
    //   The text pass picks singular for count === 1, plural otherwise.
    dateFormats: {
        years: string;
        yearsPlural: string;
        months: string;
        monthsPlural: string;
        weeks: string;
        weeksPlural: string;
        days: string;
        daysPlural: string;
        hours: string;
        hoursPlural: string;
        minutes: string;
        minutesPlural: string;
    };
}

/** Three-state gate shared by the four ads groups. */
export const ADS_GROUP_MODES = ["show", "hide", "granular"] as const;

/** Stored group mode: `show` = nothing hidden, `hide` = everything hidden, `granular` = per-flag. */
export type AdsGroupMode = (typeof ADS_GROUP_MODES)[number];

/**
 * Resolves the effective hide state of one item flag.
 *
 * * Virtual overwrite: the stored flag is the granular state and stays untouched; `hide` forces it
 *   on and `show` forces it off. Switching back to `granular` therefore restores the saved choice.
 *
 * @param mode - The group mode.
 * @param flag - The stored per-item hide flag.
 * @returns True when the item is effectively hidden.
 */
export function adsHides(mode: AdsGroupMode, flag: boolean): boolean {
    return mode === "hide" || (mode === "granular" && flag);
}

/** Ads group: Premium ads (banners + watch-sidebar cards), big-screen/promoted, brand-video promos and film offers. */
export interface AdsPromoSettings {
    mode: AdsGroupMode;
    hidePremiumBanner: boolean;
    // * Hide the single brand-video promo (ytd-brand-video-singleton-renderer, e.g. the
    //   "Watch with Premium" tile). Distinct from hideBigScreenAds, which matches promoted
    //   ytd-brand-video-shelf-renderer shelves via the promoted badge.
    hideBrandVideoPromo: boolean;
    hideBigScreenAds: boolean;
    // * Hide the film/series purchase & rental offer module (ytd-tvfilm-offer-module-renderer,
    //   "Auf YouTube ansehen" + Kaufen/Verleih) in the watch sidebar.
    hideFilmOffers: boolean;
    // * Hide the partner attribution row ("Vorschlag von …" / "Suggested by …") in the always-shown
    //   block of the watch metadata (ytd-metadata-row-renderer with an internal video link).
    hideSuggestedBy: boolean;
    // * Hide the in-player shopping timely shelf ("N Produkte im Video") — the
    //   .ytp-timely-shelf-overlay wrapper inside #movie_player. Only that banner; the
    //   featured-product pill and the shopping cards button stay untouched.
    hideVideoProducts: boolean;
}

/** Ads group: recommendation shelves (discover, shorts, gaming) — all pure CSS :has(). */
export interface AdsShelvesSettings {
    mode: AdsGroupMode;
    hideDiscoverSection: boolean;
    // * Hide the Shorts shelf on grid pages (the horizontal "Shorts" row of vertical short videos).
    //   No robust attribute on the shelf — detected via title text "Shorts" (not localized by YT),
    //   hidden via a DOM pass (inline display:none on the outer rich-section, Observer-backstopped
    //   on Polymer re-renders). Hides the outer rich-section so no grid gap remains.
    hideShortsShelf: boolean;
    // * Hide gaming shelves ("Die besten Livespiele" etc. — ytd-rich-shelf-renderer wrapping
    //   ytd-game-card-renderer). Re-render-safe pure CSS :has() on the outer rich-section —
    //   game-card element match, language-independent, no false positives on normal video shelves.
    hideGameShelves: boolean;
    // * Hide dynamic gaming shelves ("Mehr von diesem Spiel" — game-related video recommendations
    //   in a ytd-rich-shelf-renderer with the has-rounded-box-art-thumbnail-style attribute).
    //   Distinct from hideGameShelves (which targets the game-tile shelf via ytd-game-card-renderer):
    //   these shelves contain normal video items, not game tiles — identified by the box-art
    //   thumbnail-style attribute. Re-render-safe pure CSS :has() + attribute selector.
    hideDynamicGameShelves: boolean;
    // * Hide the Playables shelf ("Instant-Games, keine Downloads" — ytd-rich-shelf-renderer
    //   wrapping ytd-mini-game-card-view-model portrait game cards, links to /playables).
    //   Distinct from hideGameShelves (game-tile shelf via ytd-game-card-renderer) and
    //   hideDynamicGameShelves (box-art video shelves): Playables uses its own card view-model.
    //   Re-render-safe pure CSS :has() on the outer rich-section — element match,
    //   language-independent, no false positives on normal video shelves.
    hidePlayablesShelf: boolean;
    // * Hide the "Continue watching" shelf ("Weiter ansehen" — resume-watching items whose links
    //   carry a &t= resume timestamp inside a ytd-rich-shelf-renderer). No dedicated element or
    //   attribute — identified via the resume-timestamp link pattern (language-independent, but
    //   a shelf containing ANY partially-watched video with a &t= link would match too).
    //   Re-render-safe pure CSS :has() + attribute selector on the outer rich-section — hides
    //   the outer wrapper so no grid gap remains.
    hideContinueWatchingShelf: boolean;
    // * Hide the "Mix" shelves ("Empfohlene Künstler-Mixe" / "Recommended artist mixes") —
    //   ytd-rich-shelf-renderer whose item links carry a mix/radio marker (&start_radio=1).
    //   No dedicated element or attribute on the shelf — the mix link is the only structural
    //   marker, language-independent. Re-render-safe pure CSS :has() + attribute selector on
    //   the outer rich-section — hides the outer wrapper so no grid gap remains.
    //   warn: matches EVERY mix shelf containing such a link (e.g. "Mixes für dich") — accepted
    //   trade-off (same class as hideContinueWatchingShelf's &t= marker).
    hideMixShelves: boolean;
}

/** Ads group: surveys (inline star rating + per-card recommendation feedback). */
export interface AdsSurveySettings {
    mode: AdsGroupMode;
    // * Hide the inline star-rating survey ("Wie hat dir dieses Video gefallen?") wrapped in a
    //   ytd-rich-section-renderer. Re-render-safe pure CSS :has() on the outer rich-section —
    //   element match (ytd-inline-survey-renderer), language-independent, hides the outer wrapper
    //   (no grid gap). Console-validated: grid closes cleanly, no reserved row.
    hideInlineSurvey: boolean;
    // * Hide the per-card recommendation survey ("Wie hilfreich ist diese Empfehlung?") — a
    //   yt-slimline-survey-view-model inside lockup-attachments-view-model, i.e. INSIDE the
    //   ytd-rich-item-renderer (no own rich-section wrapper). Hiding the survey host + its
    //   attachment wrapper keeps the video card intact; a rich-section :has() rule would
    //   over-hide a whole shelf that happens to contain a surveyed card. Re-render-safe.
    hideRecommendationSurvey: boolean;
}

/**
 * Ads group: membership elements — members-only content and the "Join" button.
 *
 * * Member-only content: grid items + watch-sidebar lockups carrying the
 *   `ytBadgeShapeCommerce` badge, plus the shelf text-match fallback.
 * * Join button: `#sponsor-button` inside `ytd-video-owner-renderer`.
 * * Independent of `promo.mode` and `watchPage.enabled`: the group's own `mode` is the only gate.
 */
export interface AdsMembershipSettings {
    mode: AdsGroupMode;
    hideMemberOnly: boolean;
    hideMemberButton: boolean;
}

/**
 * Ads/promo hiding — four groups, each with a three-state `mode` (`show` / `hide` / `granular`).
 *
 * `hide` forces every item flag on, `show` forces every item flag off, and `granular` uses the
 * stored per-item flags. The stored flags are never overwritten (virtual overwrite), so switching
 * back to `granular` restores the previous per-item selection. The `ads-hide` feature resolves
 * every flag through `adsHides()`; the GUI renders the item rows only in `granular` mode.
 *
 * MIGRATION: the pre-revisit shape was a flat object (`ads.hidePremiumBanner`, etc.); the interim
 * shape had a boolean `enabled` per group. `migrateLegacySettings` maps both onto `mode`. The
 * membership group was split out of `promo.hideMemberOnly` and `watchPage.hideMemberButton`; both
 * legacy keys migrate onto `membership` with behavior-preserving effective values.
 */
export interface AdsSettings {
    promo: AdsPromoSettings;
    membership: AdsMembershipSettings;
    shelves: AdsShelvesSettings;
    survey: AdsSurveySettings;
}

/**
 * Auto-Sync Badge settings — the "Auto-synced" badge in the metadata-badge row per grid item.
 *
 * - mode: `standard` (as-is, the off state) | `hidden` (display:none) | `integrated` (icon
 *   cloned into the thumbnail duration chip, left of the duration text).
 *
 * * The integrated mode clones YouTube's own `.ytBadgeShapeIcon` 1:1 (white fill) — there is
 *   no custom icon, no custom color and no custom divider setting. The chip icon is fixed
 *   at the duration text's `1em` line box; no size setting exists (design-contracts.md).
 * * No separate `enabled` flag: `standard` is the off state (design-contracts.md).
 */
export interface AutoSyncBadgeSettings {
    mode: "standard" | "hidden" | "integrated";
}

/**
 * Hype-ranking-badge settings — the "Platz N im Hype-Ranking" badge in the metadata-badge
 * row per grid item.
 *
 * - mode: `standard` (as-is, the off state) | `hidden` (display:none) | `integrated`
 *   (native icon cloned into the thumbnail duration chip, left of the duration text).
 *
 * * Same three-mode contract as AutoSyncBadgeSettings, but a DIFFERENT glyph identifies the
 *   badge (two verified glyphs: 12px star + 24px sparkle — see core/hype-badge.ts). The
 *   integrated mode shows the icon only; the rank number stays in the (hidden) native badge
 *   and is deliberately not rendered into the chip (design-contracts.md). The chip icon is fixed at
 *   `1em` like the auto-sync icon (design-contracts.md).
 */
export interface HypeBadgeSettings {
    mode: "standard" | "hidden" | "integrated";
}

/**
 * Valid dim-watched brightness values — `off` is the single off state (design-contracts.md).
 *
 * * Single source for the settings migration, the feature validator and the shipped default.
 */
export const DIM_WATCHED_BRIGHTNESS_VALUES = ["off", "subtle", "light", "medium", "strong"] as const;

/** Dim-watched brightness preset (off = no dimming; the rest are full-veil endpoints). */
export type DimWatchedBrightness = (typeof DIM_WATCHED_BRIGHTNESS_VALUES)[number];

/**
 * Valid watch-progress step counts — single source for the settings migration, the feature
 * validator, the GUI catalog and the shipped default.
 *
 * * `1` = no graduation ("1 Stufe"): every watched item gets the full veil immediately.
 *   `N` = N buckets of `100 / N` percent over the watch progress.
 */
export const DIM_WATCHED_PROGRESS_STEP_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** Watch-progress step count (1 = immediate full veil, N = N buckets of 100/N). */
export type DimWatchedProgressSteps = (typeof DIM_WATCHED_PROGRESS_STEP_VALUES)[number];

/**
 * Dim-Watched settings — desaturates + fades thumbnails of watched videos.
 * Hovering a watched item always restores full color + opacity (design-contracts.md).
 *
 * - brightness: single enum — `off` (no dimming), then the full-veil opacity presets
 *   subtle / light / medium / strong. The former `enabled` gate collapsed into `off` (design-contracts.md).
 * - progressSteps: step count 1–10 (ADR 0001 marker values). `1` ("1 Stufe") = no graduation:
 *   every watched item gets the full veil immediately. Otherwise the watched progress (read
 *   from the thumbnail progress-bar segment width) is floored into `N` buckets of `100 / N`:
 *   `2` → 50/100 %, `3` → 33/66/100 %, `4` → 25/50/75/100 %. Each bucket scales the
 *   brightness veil by a progress factor — a half-watched video is dimmed less than a
 *   fully-watched one. Items below the first step get no veil at all.
 * - stepIntensity: how strongly the LOWER buckets are dimmed relative to the full veil
 *   (bug #5 fix). A linear bucket factor made the 25% bucket nearly invisible. The intensity
 *   enum bends the curve with ROOT exponents (medium = square root, strong = cube root) —
 *   higher intensities raise the mid buckets aggressively toward the full veil. Only
 *   effective when progressSteps > 1.
 */
export interface DimWatchedSettings {
    brightness: DimWatchedBrightness;
    progressSteps: DimWatchedProgressSteps;
    stepIntensity: "subtle" | "medium" | "strong";
}

/**
 * Hide-Elements settings — hides native YouTube elements inside grid-item lockups.
 *
 * - hideVerifiedBadge: the "Bestätigtes Original-Konto" checkmark inline icon in the channel-name
 *   link (`.ytAttributedStringInlineBlockMod` slot). Slot-based hide: when YT renders a
 *   different inline icon in the same slot (e.g. the music note), it is hidden as well —
 *   the SVG content is not distinguishable via CSS (aria-label is empty).
 */
export interface HideElementsSettings {
    enabled: boolean;
    hideVerifiedBadge: boolean;
}

/**
 * Meta-channel-link settings — turns the lockup metadata row into a channel link.
 *
 * - Hover highlights the whole `channel – views – date` row like selected text.
 * - A row click navigates to the first channel; a click on a later channel name navigates
 *   to that name — only when YouTube ships an `<a href="/@…">` for it. Rows without any
 *   channel anchor stay untouched (fail-safe).
 */
export interface MetaChannelLinkSettings {
    enabled: boolean;
}

/**
 * Preview-delay preset — the five-state delay row in the thumbnail card.
 *
 * - `off`    — native behavior: no gate, no listeners.
 * - `short`  — 500 ms added on top of YouTube's native ~86 ms hover→video delay.
 * - `normal` — 1000 ms (shipped default).
 * - `long`   — 2000 ms.
 * - `custom` — `previewDelay.customMs` (100–10000 ms, step 100).
 */
export type PreviewDelayPreset = "off" | "short" | "normal" | "long" | "custom";

/** Milliseconds added for each concrete preview-delay preset (single numeric source of truth). */
export const PREVIEW_DELAY_PRESET_MS: Record<Exclude<PreviewDelayPreset, "custom">, number> = {
    off: 0,
    short: 500,
    normal: 1000,
    long: 2000,
};

/** Lower bound of the custom preview delay (`previewDelay.customMs`). */
export const PREVIEW_DELAY_CUSTOM_MIN = 100;
/** Upper bound of the custom preview delay (`previewDelay.customMs`). */
export const PREVIEW_DELAY_CUSTOM_MAX = 10000;
/** Stepper increment of the custom preview delay (`previewDelay.customMs`). */
export const PREVIEW_DELAY_CUSTOM_STEP = 100;
/** Shipped custom preview delay (ms) — distinct from every concrete preset. */
export const PREVIEW_DELAY_CUSTOM_DEFAULT = 2000;

/**
 * Narrows an unknown value to a known preview-delay preset.
 *
 * @param value - Raw value (persisted settings or import payload).
 * @returns True when the value is one of the five presets.
 */
export function isPreviewDelayPreset(value: unknown): value is PreviewDelayPreset {
    return value === "off" || value === "short" || value === "normal" || value === "long" || value === "custom";
}

/**
 * Preview-delay settings — delays the inline hover-preview player on grid items.
 *
 * - `preset`: five-state delay preset (see {@link PreviewDelayPreset}). `off` = native
 *   behavior (no gate, no listeners); concrete presets resolve through
 *   {@link PREVIEW_DELAY_PRESET_MS}.
 * - `customMs`: delay in ms, consumed only while `preset` is `custom`
 *   (100–10000, step 100).
 * * The delay only ADDS to the native delay — it cannot make the preview appear faster.
 * * Implementation: a CSS gate (`#video-preview { visibility: hidden }` — kept in the render
 *   tree so the video can buffer) suppresses the preview while active; per-item `pointerenter`
 *   listeners lift the gate after the resolved delay (NO pointerleave — the preview overlay
 *   would instantly re-trigger it). Internal boundary crossings and overlay re-entries onto the
 *   same card are ignored, so thumbnail ↔ title/metadata keeps the delay/preview running. See
 *   features/preview-delay.ts.
 */
export interface PreviewDelaySettings {
    preset: PreviewDelayPreset;
    customMs: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Guide-Sidebar-Settings
// ─────────────────────────────────────────────────────────────────────────────
// * The left sidebar pane (guide + mini-guide). Strictly separated from the masthead:
//   the masthead group controls only the hamburger icon, the guide group controls only the pane.

/**
 * Guide surface — which YouTube guide surface the extension presents.
 *
 * - `standard`     — YT-native (mini-guide + drawer). No guide-surface mutation.
 * - `drawer-only`  — the mini-guide is hidden; the drawer is the only guide surface.
 * - `hidden`       — no guide surface at all (both renderers hidden, content offset 0).
 */
export type GuideSurface = "standard" | "drawer-only" | "hidden";

/**
 * Guide presentation — how the guide behaves while it is open.
 *
 * - `docked`  — the content is offset by the drawer width (native content shift).
 * - `float`   — the drawer floats above the content with a scrim, translucent background and
 *               blur; content width untouched.
 * - `pinned`  — the drawer is forced open (no toggle); content stays offset.
 */
export type GuidePresentation = "docked" | "float" | "pinned";

/**
 * Guide launcher — the masthead hamburger.
 *
 * `hidden` is only valid with `presentation: pinned` on drawer-based surfaces (there is no
 * way to open a drawer without a trigger). The resolver clamps imports.
 */
export type GuideLauncher = "native" | "hidden";

/**
 * Guide width preset — enum replaces the old numeric `width.mini`/`width.full` sliders.
 *
 * - `default` — YT-native 240px (no CSS/JS mutation).
 * - `compact` — 200px (CSS width-override + content-offset-override).
 * - `large`   — 280px (wider than default).
 */
export type GuideWidthPreset = "default" | "compact" | "large";

/** Guide sidebar settings — the left sidebar pane (guide/mini-guide). */
export interface GuideSettings {
    enabled: boolean;
    /** Which guide surface is presented (see GuideSurface). */
    surface: GuideSurface;
    /** How the open guide behaves (see GuidePresentation). */
    presentation: GuidePresentation;
    /** Whether the masthead hamburger is shown (see GuideLauncher). */
    launcher: GuideLauncher;
    /** Open the guide once per browser session on page load. */
    openOnStart: boolean;
    /** Styling — width as an enum preset (see GuideWidthPreset). */
    width: GuideWidthPreset;
    /** showFooter=false — hide the guide footer (links + copyright). */
    showFooter: boolean;
    /** Mini-guide (collapsed rail) styling — only relevant with `surface: standard`. */
    miniGuide: {
        /** Hide entry titles, icons only (72px mode). */
        iconOnly: boolean;
    };
    // * "Mehr anzeigen" expander control (global, not per-group).
    //   showMoreButton=true — "Mehr anzeigen" button visible (YT-native).
    //   showMoreButton=false — hide the button (all expanders hidden).
    //   showMoreDefault=true — default behavior: expander expanded (auto-expand).
    //   showMoreDefault=false — default behavior: expander collapsed (YT-native).
    //   (Curated defaults live in DEFAULT_SETTINGS — see ADR 0007.)
    showMoreButton: boolean;
    showMoreDefault: boolean;
    // * Entries — per YT guide entry: hidden flag + order array (drag-and-drop in the GUI).
    //   entries.hidden.<key> = true → hide the entry (storage semantics; the UI toggle inverts).
    //   groups.hidden.<id> = true → hide the whole group (section including title).
    //   groups.order: group order (drag-and-drop). Empty → default order.
    entries: {
        hidden: Record<string, boolean>;
        order: string[];
        groups: {
            hidden: Record<string, boolean>;
            order: string[];
        };
    };
}

/** Debug/diagnostics settings (log verbosity, auto-open panel for dev). */
export interface DebugSettings {
    logLevel: "debug" | "info" | "warn" | "error" | "silent";
    autoOpen: boolean;
}

/** Settings panel GUI settings (backdrop opacity, GUI locale, autosave delay). */
export interface GuiSettings {
    // * Panel position/size live in PanelUiState (ytTweaksPanelUi), not here — window
    //   geometry must not trigger autosave, dirty tracking, or cross-tab settings sync.
    backdropOpacity: number;
    locale: string;
    /** Autosave debounce in ms (AUTOSAVE_DELAY_MIN–AUTOSAVE_DELAY_MAX). */
    autosaveDelayMs: number;
}

/**
 * Color selection mode for a chip color setting: enum preset or custom hex.
 *
 * `default` = no override (YT-native). Other preset values map to fixed CSS colors.
 * `white`/`gray`/`dark` are neutral presets with an explicit text color (contrast-safe).
 * `custom` = use the accompanying `*Hex` field (validated as `#rgb`/`#rrggbb`/`#rrggbbaa`).
 */
export type ChipColorMode =
    "default" | "red" | "blue" | "green" | "purple" | "orange" | "white" | "gray" | "dark" | "custom";

/**
 * Watch-page related-chip-bar color override settings (active + inactive chip color).
 *
 * The watch page's related-video sidebar has its own filter-chip bar
 * (DOM: `yt-related-chip-cloud-renderer` wrapping `yt-chip-cloud-chip-renderer` — "Alle /
 * Ähnlich / Empfehlungen / …"; verified via user-provided HTML 2026-08-28). The chip DOM is
 * structurally identical to the homepage chips (same `yt-chip-cloud-chip-renderer` +
 * `ytChipShapeActive`/`ytChipShapeInactive` classes), so the CSS model mirrors `FeedChipsSettings`.
 *
 * - `activeColor`/`activeColorHex`: background of the selected chip (+ `color:#fff`).
 * - `inactiveColor`/`inactiveColorHex`: background of non-selected chips (preset colors emit a
 *   white text override).
 * - `layout`: `"collapse"` = YT-native carousel (arrows + translateX clipping on overflow),
 *   `"stack"` = wrapping chip list (arrows off, carousel transform off, chips flex-wrap:
 *   several per line when they fit, otherwise wrap — dense, not one-per-line),
 *   `"hide"` = chip bar removed entirely (`display:none`).
 * - `align`: placement of the chips inside the wrapping list (only used by `"stack"`):
 *   `"left"`, `"center"` or `"right"` per wrapped line.
 * - The `*Hex` fields are only in effect when the corresponding mode is `"custom"`; the feature
 *   validator rejects invalid hex (regex `^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`).
 */
/** Chip-bar layout mode: `collapse` = YT-native carousel, `stack` = wrapping flex list, `hide` = bar removed entirely. */
export type ChipLayout = "collapse" | "stack" | "hide";

/**
 * Explicit chip size; `standard` keeps YT's own sizing (no override), `custom` uses the
 * per-slice `chipSizeCustom` height in px.
 */
export type ChipSize = "small" | "standard" | "large" | "custom";

/** Lower bound of the custom chip height (px). */
export const CHIP_SIZE_CUSTOM_MIN = 20;
/** Upper bound of the custom chip height (px). */
export const CHIP_SIZE_CUSTOM_MAX = 56;
/** Stepper step of the custom chip height (px). */
export const CHIP_SIZE_CUSTOM_STEP = 1;
/** Shipped default of the custom chip height (px) — matches YouTube's native 32 px chip. */
export const CHIP_SIZE_CUSTOM_DEFAULT = 32;

/** Chip placement inside the wrapping list (only used by the `stack` layout). */
export type ChipAlign = "left" | "center" | "right";

/**
 * Scroll behaviour of the home chip bar: `sticky` keeps YouTube's fixed bar below the masthead,
 * `scroll` unfixes the visible wrapper so the bar scrolls away with the page.
 */
export type ChipBarScroll = "sticky" | "scroll";

/**
 * Settings scope of the Filter-Chips category.
 *
 * `separate` = one card per surface (home / history / watch / channel), each with its own slice.
 * `uniform` = one card whose slice applies to all four surfaces.
 */
export type ChipSettingsMode = "separate" | "uniform";

export interface WatchChipsSettings {
    enabled: boolean;
    /** Active (selected) chip color mode (preset or custom hex). */
    activeColor: ChipColorMode;
    /** Custom hex for the active chip — only used when `activeColor === "custom"`. */
    activeColorHex: string;
    /** Inactive (non-selected) chip color mode (preset or custom hex). */
    inactiveColor: ChipColorMode;
    /** Custom hex for inactive chips — only used when `inactiveColor === "custom"`. */
    inactiveColorHex: string;
    /** Layout mode: `collapse` = YT-native carousel, `stack` = wrapping flex list. */
    layout: ChipLayout;
    /** Explicit chip size; `standard` keeps YT's own sizing (no override). */
    chipSize: ChipSize;
    /** Custom chip height in px — only used when `chipSize === "custom"`. */
    chipSizeCustom: number;
    /** Chip placement per wrapped line; only used when `layout === "stack"`. */
    align: ChipAlign;
}

/**
 * Homepage feed-filter-chip color override settings (active + inactive chip color).
 *
 * Chips are the "Alle / Gaming / Musik / ..." row under the search bar on the YouTube homepage
 * (DOM: `yt-chip-cloud-chip-renderer` inside `iron-selector#chips` — verified via live-probe,
 * 2026-08-23; the legacy `ytd-feed-filter-chip-renderer` no longer exists). The visible
 * background surface is the inner `<div class="ytChipShapeChip ytChipShapeActive|Inactive">`
 * (verified via live-DOM dump 2026-08-26).
 *
 * - `activeColor`/`activeColorHex`: background of the selected chip. `color:#fff` is applied
 *   alongside the background so text stays readable on colored backgrounds (dark+light).
 * - `inactiveColor`/`inactiveColorHex`: background of non-selected chips. Preset colors emit a
 *   white text override; `default`/`custom` keep YT's native text color.
 * - `layout`: `"stack"` is offered like on the watch page. The home bar's visible wrapper is
 *   `position:fixed` (out of flow), so the wrapped height is mirrored into
 *   `--yt-tweaks-chip-bar-h` by a measured pass (`feed-chips` run/restore) and the bar stays
 *   sticky below the masthead (see docs/architecture/feed-chips.md).
 *
 * The `*Hex` fields are only in effect when the corresponding mode is `"custom"`; the feature
 * validator rejects invalid hex (regex `^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`).
 */
export interface FeedChipsSettings {
    enabled: boolean;
    /** Active (selected) chip color mode (preset or custom hex). */
    activeColor: ChipColorMode;
    /** Custom hex for the active chip — only used when `activeColor === "custom"`. */
    activeColorHex: string;
    /** Inactive (non-selected) chip color mode (preset or custom hex). */
    inactiveColor: ChipColorMode;
    /** Custom hex for inactive chips — only used when `inactiveColor === "custom"`. */
    inactiveColorHex: string;
    /** Layout mode: `collapse` = YT-native carousel, `stack` = wrapping flex list, `hide` = bar removed. */
    layout: ChipLayout;
    /** Explicit chip size; `standard` keeps YT's own sizing (no override). */
    chipSize: ChipSize;
    /** Custom chip height in px — only used when `chipSize === "custom"`. */
    chipSizeCustom: number;
    /** Chip placement per wrapped line; only used when `layout === "stack"`. */
    align: ChipAlign;
}

/**
 * Channel-page filter-chip color override settings (active + inactive chip color).
 *
 * Chips are the channel page's filter/sort chip row (`yt-chip-cloud-chip-renderer` inside
 * `yt-chip-cloud-renderer`). The CSS model is identical to `watchChips` — only the page scope
 * (`channel`) and the outer renderer differ. `hide` removes the filter-chip bar, never the
 * channel tab bar.
 *
 * The `*Hex` fields are only in effect when the corresponding mode is `"custom"`; the feature
 * validator rejects invalid hex (regex `^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`).
 */
export interface ChannelChipsSettings {
    enabled: boolean;
    /** Active (selected) chip color mode (preset or custom hex). */
    activeColor: ChipColorMode;
    /** Custom hex for the active chip — only used when `activeColor === "custom"`. */
    activeColorHex: string;
    /** Inactive (non-selected) chip color mode (preset or custom hex). */
    inactiveColor: ChipColorMode;
    /** Custom hex for inactive chips — only used when `inactiveColor === "custom"`. */
    inactiveColorHex: string;
    /** Layout mode: `collapse` = YT-native carousel, `stack` = wrapping flex list, `hide` = bar removed. */
    layout: ChipLayout;
    /** Explicit chip size; `standard` keeps YT's own sizing (no override). */
    chipSize: ChipSize;
    /** Custom chip height in px — only used when `chipSize === "custom"`. */
    chipSizeCustom: number;
    /** Chip placement per wrapped line; only used when `layout === "stack"`. */
    align: ChipAlign;
}

/**
 * History-page filter-chip color override settings (active + inactive chip color).
 *
 * The history page (`/feed/history`) renders its own filter chip row ("Alle / Videos / Shorts /
 * Podcasts"). The chip surface is the same `yt-chip-cloud-chip-renderer` +
 * `.ytChipShapeChip ytChipShapeActive|Inactive` structure as home/channel, so the CSS model is
 * identical — only the page scope (`history`) differs. `hide` removes the filter-chip bar.
 *
 * * DOM-Fixture: the `history-chips` scene pins the outer wrapper + the stack targets; until a
 *   capture exists the feature emits documented candidates (dead rules are harmless).
 *
 * The `*Hex` fields are only in effect when the corresponding mode is `"custom"`; the feature
 * validator rejects invalid hex (regex `^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`).
 */
export interface HistoryChipsSettings {
    enabled: boolean;
    /** Active (selected) chip color mode (preset or custom hex). */
    activeColor: ChipColorMode;
    /** Custom hex for the active chip — only used when `activeColor === "custom"`. */
    activeColorHex: string;
    /** Inactive (non-selected) chip color mode (preset or custom hex). */
    inactiveColor: ChipColorMode;
    /** Custom hex for inactive chips — only used when `inactiveColor === "custom"`. */
    inactiveColorHex: string;
    /** Layout mode: `collapse` = YT-native carousel, `stack` = wrapping flex list, `hide` = bar removed. */
    layout: ChipLayout;
    /** Explicit chip size; `standard` keeps YT's own sizing (no override). */
    chipSize: ChipSize;
    /** Custom chip height in px — only used when `chipSize === "custom"`. */
    chipSizeCustom: number;
    /** Chip placement per wrapped line; only used when `layout === "stack"`. */
    align: ChipAlign;
}

/** Lower bound of the watch-history grid column count. */
export const HISTORY_COLUMNS_MIN = 1;
/** Upper bound of the watch-history grid column count. */
export const HISTORY_COLUMNS_MAX = 8;
/** Shipped default of the watch-history grid column count (matches YT's 4-column card feel). */
export const HISTORY_COLUMNS_DEFAULT = 4;

/**
 * Layout mode of the watch-history page (`/feed/history`).
 *
 * `"list"` is YouTube-native (nothing is emitted); `"grid"` renders the entries as a card
 * grid (thumbnail above title/meta) inside every day section.
 */
export type HistoryLayout = "list" | "grid";

/** Fixed day-divider palette: native theme-adaptive gray or YouTube brand red. */
export type HistoryDividerColor = "gray" | "red";

/**
 * Watch-history page layout settings.
 *
 * - `layout`: `"list"` (default) keeps YouTube's row list; `"grid"` switches to the card grid.
 * - `columns`: fixed column count of the grid mode, clamped to
 *   [HISTORY_COLUMNS_MIN, HISTORY_COLUMNS_MAX] by the feature CSS.
 * - `showTitleIcon`: `false` (default) keeps YouTube's page title plain; `true` renders the
 *   masthead history glyph before the page title only. The glyph is sized `1em` and tinted
 *   `currentColor`, so it follows the page-title font size. Day headings never receive it.
 * - `showDayDivider`: `false` (default) keeps the native spacing; `true` frames every day
 *   heading with a 2px rule: a short fixed segment before the text and a flexible segment to
 *   the right content edge. Both segments share the heading's line box.
 * - `dayDividerColor`: `"gray"` (default) keeps the native 10% layer token; `"red"` uses the
 *   YouTube brand red `#ff0000`. Unknown values fall back to gray.
 * - `hideShorts`: `false` (default) keeps the Shorts shelves; `true` hides the dedicated
 *   Shorts reel shelves and standalone Shorts lockups on the history page.
 * - `hideSecondary`: `false` (default) keeps YouTube's right column (history search, clear,
 *   pause, manage); `true` hides it and lets the content column take the freed width.
 */
export interface HistorySettings {
    layout: HistoryLayout;
    columns: number;
    showTitleIcon: boolean;
    showDayDivider: boolean;
    dayDividerColor: HistoryDividerColor;
    hideShorts: boolean;
    hideSecondary: boolean;
}

/**
 * Filter-Chips scope settings: one card per surface or one card for all surfaces.
 *
 * - `mode: "separate"` → each chip feature reads its own slice (`feedChips` / `historyChips` /
 *   `watchChips` / `channelChips`) with its own enable switch.
 * - `mode: "uniform"` → all four features read `uniform` and ignore their own slices. The
 *   per-surface slices stay persisted, so switching modes is lossless (no copying).
 */
export interface ChipSettings {
    mode: ChipSettingsMode;
    /** Shared chip slice used by all four surfaces while `mode === "uniform"`. */
    uniform: FeedChipsSettings;
    /**
     * Scroll behaviour of the home chip bar only (independent of `mode`):
     * `sticky` keeps YouTube's fixed bar below the masthead, `scroll` lets it scroll away.
     */
    homeScroll: ChipBarScroll;
}

/**
 * Grid-column-count preset for the Startpage category (homepage + other grid pages).
 *
 * `"default"` = YT-native responsive (no override), `"1"`–`"10"` = fixed column count,
 * `"custom"` = numeric input via `customColumns`. Number presets are string-enum values
 * (Select stores strings; the feature resolves them via a typed PRESET map).
 */
export type GridColumnsPreset = "default" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "custom";

/**
 * Watch-page action-button visibility mode: "standard" (visible, YT-native) or
 * "verstecken" (hidden via display:none / inline-style).
 */
export type WatchActionButtonMode = "standard" | "verstecken";

/**
 * Watch-page action-bar alignment: `left` packs the actions next to the channel block;
 * `right` is YouTube's native right-aligned layout and emits no CSS.
 */
export type WatchPageActionsAlign = "left" | "right";

/** Bounds/default/step for the left-aligned action-bar gap in px. */
export const WATCH_ACTIONS_GAP_MIN = 0;
export const WATCH_ACTIONS_GAP_MAX = 48;
export const WATCH_ACTIONS_GAP_DEFAULT = 16;
export const WATCH_ACTIONS_GAP_STEP = 1;

/**
 * Watch-page collapsed-description line-count preset — overrides the `#snippet`
 * `max-height` inside `ytd-text-inline-expander` (2rem per line). "3" matches YT's
 * native default (6rem) and emits no override.
 */
export type WatchDescriptionLines = "2" | "3" | "4" | "5";

/**
 * Watch-page layout settings — metadata & action buttons of `ytd-watch-metadata`
 * (the `/watch` page above-the-fold region).
 *
 * - `actionsAlign`: pack the action bar left next to the channel block (`left`) or keep
 *   YouTube's native right-aligned layout (`right`, default).
 * - `actionsGap`: remaining gap in px between the channel block and the actions in left mode
 *   (`0` makes both groups touch); ignored in right mode.
 * - `hideLikeDislike`: hide the entire segmented like+dislike block
 *   (`segmented-like-dislike-button-view-model`).
 * - `shareButton` / `saveButton` / `downloadButton` / `thanksButton`: per-button enum
 *   ("standard"|"verstecken"). Share/Save are matched via a locale-aware JS DOM pass
 *   (aria-label text-match); Download and Thanks are language-independent (custom
 *   element / non-localized "Thanks" aria-label, pure CSS).
 * - `descriptionClickFold`: click on the description background toggles expand/collapse
 *   (links & buttons excluded) — single capture listener delegated on `document`
 *   (re-render-immune), plus a theme-color hover rule for the expanded box (CSS).
 * - `descriptionLines`: collapsed snippet line count (`#snippet` max-height override).
 * - `chatReplayButton`: replace the chat-replay teaser carousel (`#teaser-carousel`) with an
 *   icon action button after like/dislike that toggles the native chat frame via
 *   `ytd-live-chat-frame#chat.onShowHideChat()` (no own show/hide logic).
 * - `cinemaExpanded`: force the theater/cinema player height to `calc(100vh - masthead height)`
 *   (near-fullscreen with the masthead visible); no effect outside theater or in fullscreen.
 */
export interface WatchPageSettings {
    enabled: boolean;
    actionsAlign: WatchPageActionsAlign;
    actionsGap: number;
    hideLikeDislike: boolean;
    shareButton: WatchActionButtonMode;
    saveButton: WatchActionButtonMode;
    downloadButton: WatchActionButtonMode;
    thanksButton: WatchActionButtonMode;
    descriptionClickFold: boolean;
    descriptionLines: WatchDescriptionLines;
    chatReplayButton: boolean;
    cinemaExpanded: boolean;
}

/**
 * Default secondary-column width used by the `horizontal` mode.
 *
 * * The `dynamic` mode is YouTube-native and ignores the stored width entirely.
 * * Kept at YouTube's nominal 402 px as the shipped horizontal default and as the migration
 *   base for the old width presets.
 */
export const WATCH_SECONDARY_NATIVE_WIDTH = 402;

/** Lowest secondary-column width in `horizontal` (0 hides the column). */
export const WATCH_SECONDARY_WIDTH_MIN = 0;

/** Stepper resolution: 1 unit per step; typed decimal values are allowed. */
export const WATCH_SECONDARY_WIDTH_STEP = 1;

/** Real CSS units the secondary-column width can be stored and emitted in. */
export const WATCH_SECONDARY_UNITS = ["px", "rem", "vw"] as const;

/** A secondary-column CSS width unit. */
export type WatchSecondaryUnit = (typeof WATCH_SECONDARY_UNITS)[number];

/** Lowest extra watch-page content width (0 keeps YouTube's calculation). */
export const WATCH_SECONDARY_EXTRA_WIDTH_MIN = 0;

/** Stepper resolution for the extra watch-page content width. */
export const WATCH_SECONDARY_EXTRA_WIDTH_STEP = 1;

/** Default extra watch-page content width (no additional width). */
export const WATCH_SECONDARY_EXTRA_WIDTH_DEFAULT = 0;

/**
 * Layout modes for the watch page's secondary column.
 *
 * * `dynamic` (default) is YouTube-native: no width override, no item limit, only the
 *   explicit gutter rules.
 * * `vertical` pins the single-column (stacked) state, applies the item limit, and ignores
 *   the width.
 * * `horizontal` pins the two-column state, applies the stored width, and clears YouTube's
 *   newer split-scroll/fixed-panel layout.
 * * `tabs` replaces the stacked column below the video with a tab host (comments /
 *   recommendations / optional extras) and applies the item limit.
 */
export const WATCH_SECONDARY_LAYOUT_MODES = ["dynamic", "vertical", "horizontal", "tabs"] as const;

/** A secondary-column layout mode. */
export type WatchSecondaryLayoutMode = (typeof WATCH_SECONDARY_LAYOUT_MODES)[number];

/**
 * Handling of secondary-column extras (live chat + playlist panel) in the `tabs` mode.
 *
 * * `above` (default) keeps them as full-width blocks above the tab host; `tab` bundles
 *   them into one dedicated extras tab. The setting is a no-op outside `tabs`.
 */
export const WATCH_SECONDARY_EXTRAS_MODES = ["above", "tab"] as const;

/** An extras placement mode for the tab view. */
export type WatchSecondaryExtrasMode = (typeof WATCH_SECONDARY_EXTRAS_MODES)[number];

/**
 * Recommendation item count: displayed items before the "show more" button.
 *
 * * Bounds/default mirror YouTube's own grid limit (9 slots), the reference width mirrors
 *   `startpage.baseWidth` (1920 = the width at which the configured count fully applies).
 */
export const WATCH_SECONDARY_ITEM_MIN = 1;

/** Upper bound of the recommendation item count. */
export const WATCH_SECONDARY_ITEM_MAX = 10;

/** Default recommendation item count (YouTube's own grid limit). */
export const WATCH_SECONDARY_ITEM_DEFAULT = 9;

/** Default reference width for the dynamic item-count mode. */
export const WATCH_SECONDARY_ITEM_REF_DEFAULT = 1920;

/**
 * How the item count reacts to the viewport width.
 *
 * * `static` keeps the configured count; `dynamic` scales it like the startpage grid
 *   (`round(count × innerWidth / reference width)`, clamped to 1..count).
 */
export type WatchSecondaryItemCountMode = "static" | "dynamic";

/** All supported item-count modes. */
export const WATCH_SECONDARY_ITEM_COUNT_MODES: readonly WatchSecondaryItemCountMode[] = ["static", "dynamic"];

/**
 * Watch-page secondary-column settings.
 *
 * * `dynamic` (default) is YouTube-native: the arrangement, width and recommendation
 *   continuation are YouTube's; only `enforce`/`extraWidth` may add gutter rules.
 * * `width` + `widthUnit` are emitted verbatim only in `horizontal` (`40.2rem`,
 *   `20.9375vw`, `402px`); `width: 0` hides `#secondary` there. Both are ignored in
 *   `dynamic`, `vertical` and `tabs`.
 * * `vertical`/`tabs` apply `itemCount` via YouTube's `displayed-items-count` and the
 *   feature's show-more button; `dynamic` and `horizontal` leave it untouched.
 * * `extrasMode` is only consumed by `tabs`: `above` pins live chat and the playlist panel
 *   above the tab host, `tab` bundles both in one extras tab.
 * * `enforce` gates the watch-page gutter calculation: `true` (default) adds `extraWidth`
 *   to YouTube's `#columns` cap and enforces the remaining side gutter at every viewport
 *   size (including `/embed/`); `false` leaves YouTube's layout untouched.
 * * `extraWidth` + `extraWidthUnit` widen the watch content symmetrically: the cap grows by
 *   the stored length and the native 24px side gutter shrinks by half of it (clamped at 0).
 */
export interface WatchSecondarySettings {
    enabled: boolean;
    layoutMode: WatchSecondaryLayoutMode;
    width: number;
    widthUnit: WatchSecondaryUnit;
    itemCount: number;
    itemCountMode: WatchSecondaryItemCountMode;
    itemBaseWidth: number;
    extrasMode: WatchSecondaryExtrasMode;
    enforce: boolean;
    extraWidth: number;
    extraWidthUnit: WatchSecondaryUnit;
}

/**
 * Column-count mode for the Startpage grid.
 *
 * `"static"` keeps the resolved column count fixed at every window width (pre-dynamic
 * behavior); `"dynamic"` shrinks the count as the window narrows so item size stays
 * roughly constant.
 */
export type GridColumnMode = "static" | "dynamic";

/**
 * Startpage settings — overrides the number of video columns on the homepage grid.
 *
 * - `columnsPreset`: `"default"` emits no CSS override (YT-native responsive);
 *   `"1"`–`"10"` set `--ytd-rich-grid-items-per-row` on `ytd-rich-grid-renderer`
 *   to the chosen fixed count; `"custom"` defers to `customColumns`.
 * - `customColumns`: numeric column count used only when `columnsPreset === "custom"`.
 *   Clamped to [1, 10] in the feature CSS; validated against the same range.
 * - `columnMode`: `"static"` = one fixed count (default), `"dynamic"` = the count scales
 *   with the window width. Item width is grid width / columns (16:9 thumbnail), so a
 *   constant item size requires columns proportional to width.
 * - `baseWidth`: window width in px at which the configured count applies in dynamic mode
 *   (`N(W) = clamp(round(baseN * W / baseWidth), 1, baseN)` -> derived step
 *   `baseWidth / baseN`, e.g. 8 columns @ 1920 px = one column less per 240 px).
 *   Floor is 1 column. Only used when `columnMode === "dynamic"`.
 */
export interface StartpageSettings {
    enabled: boolean;
    columnsPreset: GridColumnsPreset;
    customColumns: number;
    columnMode: GridColumnMode;
    baseWidth: number;
}

/** When the floating scroll chips are revealed. */
export type ScrollToastBehaviour = "always" | "hover" | "scroll" | "combined";
/** Hover-zone height as a fraction of the viewport. */
export type ScrollToastRange = "small" | "normal" | "wide" | "large";
/** Auto-hide delay for a chip revealed by scrolling. */
export type ScrollToastTimeout = "never" | "fast" | "normal" | "slow";
/**
 * Visual anatomy of the floating scroll chips.
 *
 * - `icon+text` = pill with chevron + label (default);
 * - `text` = pill with label only;
 * - `icon` = round icon-only button.
 *
 * * The legacy persisted value `chip` normalizes to `icon+text`.
 */
export type ScrollToastStyle = "icon" | "text" | "icon+text";

/** Horizontal anchor of both chips and of their hover band. */
export type ScrollToastPosition = "left" | "center" | "right";

/**
 * Chip size preset; `custom` reads `sizeCustom` in `sizeCustomUnit`.
 *
 * * The preset is the chip height — every other chip dimension is derived from it in CSS
 *   (font size, glyph, padding, radius, icon-circle diameter).
 */
export type ScrollToastSize = "small" | "medium" | "large" | "custom";

/** Real CSS units a custom chip height can be stored in. */
export type ScrollToastSizeUnit = "px" | "rem" | "vw";

/**
 * Click tolerance around a visible chip; `custom` reads `toleranceCustom`.
 *
 * * The tolerance ring enlarges the clickable box of a visible chip, so a near-miss click
 *   jumps instead of reaching the YouTube node underneath. `off` keeps the exact chip box.
 */
export type ScrollToastTolerance = "off" | "small" | "medium" | "large" | "custom";

/**
 * Chip background treatment.
 *
 * * `off` removes the fill entirely (color selection has no effect); `minimal` is the
 *   shipped opaque surface; `normal` / `strong` add a `currentColor` contour on top.
 */
export type ScrollToastSurface = "off" | "minimal" | "normal" | "strong";

/** Outer elevation-shadow intensity of the scroll chips. */
export type ScrollToastShadow = "off" | "minimal" | "normal" | "strong";

/** Extent (blur + spread) of the outer elevation shadow; `minimal` is the shipped geometry. */
export type ScrollToastShadowSize = "minimal" | "normal" | "strong";

/** Blur/spread pair of one shadow layer. */
export interface ScrollToastShadowLayer {
    blur: number;
    spread: number;
}

/**
 * Custom scroll-toast settings — two floating jump chips at the viewport edge.
 *
 * - `top` / `bottom`: include the corresponding chip.
 * - `behaviour`: `always` = persistent, `hover` = pointer in the anchored zone,
 *   `scroll` = the direction chip after scrolling, `combined` = hover OR scroll.
 * - `hoverRange`: zone height as a viewport fraction (see
 *   {@link SCROLL_TOAST_HOVER_FRACTIONS}); only consumed by `hover` / `combined`.
 * - `timeout`: how long a scroll-triggered chip stays visible (see
 *   {@link SCROLL_TOAST_TIMEOUT_MS}); `never` keeps it until the opposite scroll/edge.
 * - `style`: chip anatomy (see {@link ScrollToastStyle}).
 * - `surface`: chip background treatment (see {@link ScrollToastSurface}).
 * - `color`: surface color preset (shared Filter-Chips palette); `colorHex` supplies the
 *   custom color when `color === "custom"` and `surface !== "off"`.
 * - `shadow` / `shadowSize`: outer elevation-shadow intensity and extent. `minimal` in both
 *   reproduces the shipped look; `off` removes the outer layers.
 * - `position`: horizontal anchor of the chips and of the hover band.
 * - `size` / `sizeCustom` / `sizeCustomUnit`: chip height (preset or custom length).
 * - `edgeOffset`: distance from every viewport edge in px (default 16).
 * - `tolerance` / `toleranceCustom`: click tolerance ring around a visible chip (preset or
 *   custom px); `off` keeps the exact chip box.
 *
 * * Jump semantics are fixed: top → page top (player visible), bottom → document end. There
 *   is no user-facing jump mode and no bottom-jump overlap setting.
 */
export interface ScrollToastSettings {
    enabled: boolean;
    top: boolean;
    bottom: boolean;
    behaviour: ScrollToastBehaviour;
    hoverRange: ScrollToastRange;
    timeout: ScrollToastTimeout;
    style: ScrollToastStyle;
    /** Chip background treatment; `off` removes the fill and the color override. */
    surface: ScrollToastSurface;
    color: ChipColorMode;
    colorHex: string;
    position: ScrollToastPosition;
    size: ScrollToastSize;
    /** Custom chip height — only used when `size === "custom"`. */
    sizeCustom: number;
    /** Unit of `sizeCustom` (storage-unit stepper). */
    sizeCustomUnit: ScrollToastSizeUnit;
    /** Distance from each viewport edge to the chips, in px. */
    edgeOffset: number;
    /** Outer elevation-shadow intensity. */
    shadow: ScrollToastShadow;
    /** Outer elevation-shadow extent; only used when `shadow !== "off"`. */
    shadowSize: ScrollToastShadowSize;
    /** Click tolerance preset around a visible chip. */
    tolerance: ScrollToastTolerance;
    /** Custom click tolerance in px — only used when `tolerance === "custom"`. */
    toleranceCustom: number;
}

/** Auto-hide delay per timeout preset (ms); `never` disables the timer. */
export const SCROLL_TOAST_TIMEOUT_MS: Record<ScrollToastTimeout, number> = {
    never: 0,
    fast: 1500,
    normal: 3000,
    slow: 6000,
};

/** Hover-zone height per range preset, as a fraction of the viewport height. */
export const SCROLL_TOAST_HOVER_FRACTIONS: Record<ScrollToastRange, number> = {
    small: 1 / 10,
    normal: 1 / 8,
    wide: 1 / 6,
    large: 1 / 4,
};

/** Baseline width of a hover zone in CSS px; wider chips widen the zone (measured). */
export const SCROLL_TOAST_HOVER_ZONE_WIDTH_PX = 160;

/** Valid horizontal anchors of the scroll-chips. */
export const SCROLL_TOAST_POSITIONS: readonly ScrollToastPosition[] = ["left", "center", "right"];

/** Valid chip-size presets. */
export const SCROLL_TOAST_SIZES: readonly ScrollToastSize[] = ["small", "medium", "large", "custom"];

/** Chip height per size preset in px; the rest of the anatomy derives from it. */
export const SCROLL_TOAST_SIZE_MAP: Record<Exclude<ScrollToastSize, "custom">, number> = {
    small: 26,
    medium: 32,
    large: 40,
};

/** Lower bound of the custom chip height in the active unit. */
export const SCROLL_TOAST_SIZE_CUSTOM_MIN = 1;
/** Upper bound of the custom chip height in the active unit. */
export const SCROLL_TOAST_SIZE_CUSTOM_MAX = 96;
/** Stepper step of the custom chip height. */
export const SCROLL_TOAST_SIZE_CUSTOM_STEP = 1;
/** Shipped default of the custom chip height (matches the medium preset). */
export const SCROLL_TOAST_SIZE_CUSTOM_DEFAULT = 32;
/** Units a custom chip height can be stored in (storage-unit stepper). */
export const SCROLL_TOAST_SIZE_UNITS: readonly ScrollToastSizeUnit[] = ["px", "rem", "vw"];

/** Lower bound of the edge offset in px. */
export const SCROLL_TOAST_EDGE_OFFSET_MIN = 0;
/** Upper bound of the edge offset in px. */
export const SCROLL_TOAST_EDGE_OFFSET_MAX = 48;
/** Stepper step of the edge offset in px. */
export const SCROLL_TOAST_EDGE_OFFSET_STEP = 1;

/** Valid click-tolerance presets. */
export const SCROLL_TOAST_TOLERANCES: readonly ScrollToastTolerance[] = ["off", "small", "medium", "large", "custom"];

/** Click-tolerance ring size per preset in px; `off` keeps the exact chip box. */
export const SCROLL_TOAST_TOLERANCE_PX: Record<Exclude<ScrollToastTolerance, "custom">, number> = {
    off: 0,
    small: 8,
    medium: 16,
    large: 24,
};

/** Lower bound of the custom click tolerance in px. */
export const SCROLL_TOAST_TOLERANCE_CUSTOM_MIN = 0;
/** Upper bound of the custom click tolerance in px. */
export const SCROLL_TOAST_TOLERANCE_CUSTOM_MAX = 64;
/** Stepper step of the custom click tolerance. */
export const SCROLL_TOAST_TOLERANCE_CUSTOM_STEP = 1;
/** Shipped default of the custom click tolerance (matches the medium preset). */
export const SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT = 16;

/** Valid chip-surface presets. */
export const SCROLL_TOAST_SURFACES: readonly ScrollToastSurface[] = ["off", "minimal", "normal", "strong"];
/** Valid shadow-intensity presets. */
export const SCROLL_TOAST_SHADOWS: readonly ScrollToastShadow[] = ["off", "minimal", "normal", "strong"];
/** Valid shadow-extent presets. */
export const SCROLL_TOAST_SHADOW_SIZES: readonly ScrollToastShadowSize[] = ["minimal", "normal", "strong"];

/** Outer shadow alpha per intensity for the tight and the ambient layer. */
export const SCROLL_TOAST_SHADOW_ALPHA: Record<Exclude<ScrollToastShadow, "off">, readonly [number, number]> = {
    minimal: [0.45, 0.28],
    normal: [0.55, 0.36],
    strong: [0.68, 0.46],
};

/** Blur/spread geometry per shadow extent for the tight and the ambient layer. */
export const SCROLL_TOAST_SHADOW_GEOMETRY: Record<
    ScrollToastShadowSize,
    readonly [ScrollToastShadowLayer, ScrollToastShadowLayer]
> = {
    minimal: [
        { blur: 8, spread: 4 },
        { blur: 16, spread: 8 },
    ],
    normal: [
        { blur: 12, spread: 6 },
        { blur: 24, spread: 12 },
    ],
    strong: [
        { blur: 18, spread: 9 },
        { blur: 36, spread: 18 },
    ],
};

/** Bounds/default for the anonymize blur strength in px (catalog slider: 2-50). */
export const ANONYMIZE_BLUR_MIN = 2;
export const ANONYMIZE_BLUR_MAX = 50;
export const ANONYMIZE_BLUR_DEFAULT = 4;

/** System-level toggles (global kill-switch + anonymize layer). */
export interface SystemSettings {
    // * Global kill-switch: when false, the observer stops, the tweak stylesheet is removed,
    //   and all DOM mutations are restored to YouTube's original state. Persists in the settings
    //   JSON (migrated from the legacy separate GM key `ytTweaksEnabled`).
    tweaksEnabled: boolean;
    // * Anonymize layer: CSS-only blur over sensitive texts + avatars (screenshots without
    //   identifying data). Independent of `tweaksEnabled` (survives kill-switch-off).
    anonymize: boolean;
    // * Blur strength in px applied by the anonymize layer. Applied to text as-is; images
    //   (thumbnails, avatars, video) get 1.5x (faces/images need more to be unrecognizable).
    //   Slider: 2-50. (Curated default lives in DEFAULT_SETTINGS — ADR 0007.)
    anonymizeBlur: number;
}

/**
 * Video-item zone gates — one real switch per visible zone of the feed card.
 *
 * * The five panel areas of the `video-item` category are the zones of the card:
 *   thumbnail, duration-chip badges, typography, metadata row, views/date. Typography
 *   reuses the existing `styling.enabled` gate; the other four areas own a leaf here
 *   (design-contracts.md).
 * * Consumed as an AND-condition on top of each feature's own slice gate: a zone off
 *   restores the YouTube-native state for its whole area, a feature gate off only its
 *   single function. Defaults are `true` so existing installs keep their behavior.
 */
export interface ZonesSettings {
    /** Thumbnail zone: watched-video dimming + hover preview delay. */
    thumbnail: boolean;
    /** Badge zone: Auto-Sync, Hype-Ranking and Streamed treatments on the duration chip. */
    badges: boolean;
    /** Metadata-row zone: avatar, verified checkmark, channel link, 3-dot button. */
    metaRow: boolean;
    /** Views/date zone: view-count and relative-date shortening plus their icons. */
    stats: boolean;
}

/** Root settings shape — single source of truth, persisted via GM_setValue. */
export interface Settings {
    styling: StylingSettings;
    zones: ZonesSettings;
    textShorten: TextShortenSettings;
    ads: AdsSettings;
    autoSyncBadge: AutoSyncBadgeSettings;
    hypeBadge: HypeBadgeSettings;
    dimWatched: DimWatchedSettings;
    hideElements: HideElementsSettings;
    metaChannelLink: MetaChannelLinkSettings;
    previewDelay: PreviewDelaySettings;
    guide: GuideSettings;
    feedChips: FeedChipsSettings;
    historyChips: HistoryChipsSettings;
    watchChips: WatchChipsSettings;
    channelChips: ChannelChipsSettings;
    /** Scope mode + shared slice of the Filter-Chips category (separate vs. uniform). */
    chipSettings: ChipSettings;
    startpage: StartpageSettings;
    /** Watch-history page layout (list vs. card grid). */
    history: HistorySettings;
    watchPage: WatchPageSettings;
    watchSecondary: WatchSecondarySettings;
    /** Custom floating scroll chips (top/bottom jump toasts). */
    scrollToast: ScrollToastSettings;
    debug: DebugSettings;
    gui: GuiSettings;
    system: SystemSettings;
}

/** Default settings used on first load, reset, and as the deep-merge base for saved values.
 *
 * ~ CURATED DEFAULTS (ADR 0007): the shipped defaults are the author's own setup — an
 *   opinionated "this is how YouTube should look" baseline (adaptive single-line meta rows,
 *   centered titles, ads/promo shelves hidden, guide hidden, red chips, …) instead of a
 *   YT-native opt-in baseline. Saved settings always win over these defaults
 *   (mergeWithDefaults), so existing installs are never silently re-styled.
 */
export const DEFAULT_SETTINGS: Settings = {
    styling: {
        enabled: true,
        titleSize: 1.35,
        metaSize: 1.15,
        metaSpacing: 0.65,
        titleSizeUnit: "rem",
        metaSizeUnit: "rem",
        metaSpacingUnit: "rem",
        titleMaxLines: "3",
        titleAlign: "center",
        metaAlign: "center",
        metaLayout: "mixed",
        metaStatsGap: "normal",
        avatar: {
            enabled: true,
            hide: true,
            size: "medium",
            margin: 1.2,
            marginUnit: "rem",
        },
        menuButton: {
            enabled: true,
            visibility: "visible",
            size: "default",
            arrangement: "vertical",
            position: "top",
            reserveSpace: false,
        },
        forceEqualHeight: true,
        masthead: {
            leftEnabled: true,
            searchEnabled: true,
            rightEnabled: true,
            buttonsEnabled: true,
            stylingEnabled: true,
            hideCreateButton: true,
            hideMicButton: true,
            hideSearchButton: true,
            searchWidthPct: 30,
            hideNotification: "default",
            logoMode: "default",
            historyButton: "left",
            subscriptionsButton: "left",
            playlistsButton: "none",
            watchLaterButton: "left",
            likedVideosButton: "none",
            myVideosButton: "none",
            downloadsButton: "none",
            settingsButton: "right",
            buttonOrder: [
                "subscriptions",
                "history",
                "watchLater",
                "playlists",
                "likedVideos",
                "myVideos",
                "downloads",
                "settings",
            ],
            logoSpacing: 1.3,
            buttonSpacing: 0.25,
            rightSpacing: 1.3,
            logoSpacingUnit: "rem",
            buttonSpacingUnit: "rem",
            rightSpacingUnit: "rem",
            leftBarAlign: "logo",
            rightBarAlign: "buttons",
            toprowOpacityIdle: 100,
            toprowAnimSpeed: 150,
        },
    },
    zones: {
        thumbnail: true,
        badges: true,
        metaRow: true,
        stats: true,
    },
    textShorten: {
        shortenDate: true,
        viewsWordMode: "none",
        viewsGap: "whitespace",
        viewsGapPx: UNIT_GAP_PX_DEFAULT,
        icons: { viewsIcon: "auge", dateIcon: true, sizeEm: 0.9 },
        views: {
            roundMode: "round",
            decimals: 1,
            suffixes: { k: "k", M: "M", B: "B", T: "T" },
        },
        dateGap: "whitespace",
        dateGapPx: UNIT_GAP_PX_DEFAULT,
        dateFormats: {
            years: "Y",
            yearsPlural: "",
            months: "M",
            monthsPlural: "",
            weeks: "W",
            weeksPlural: "",
            days: "D",
            daysPlural: "",
            hours: "h",
            hoursPlural: "",
            minutes: "m",
            minutesPlural: "",
        },
    },
    ads: {
        promo: {
            mode: "hide",
            hidePremiumBanner: true,
            hideBrandVideoPromo: true,
            hideBigScreenAds: true,
            hideFilmOffers: true,
            hideSuggestedBy: true,
            hideVideoProducts: true,
        },
        membership: {
            mode: "hide",
            hideMemberOnly: true,
            hideMemberButton: true,
        },
        shelves: {
            mode: "hide",
            hideDiscoverSection: true,
            hideShortsShelf: true,
            hideGameShelves: true,
            hideDynamicGameShelves: true,
            hidePlayablesShelf: true,
            hideContinueWatchingShelf: true,
            hideMixShelves: true,
        },
        survey: {
            mode: "hide",
            hideInlineSurvey: true,
            hideRecommendationSurvey: true,
        },
    },
    autoSyncBadge: {
        mode: "integrated",
    },
    hypeBadge: {
        mode: "standard",
    },
    dimWatched: {
        brightness: "medium",
        progressSteps: 3,
        stepIntensity: "medium",
    },
    hideElements: {
        enabled: true,
        hideVerifiedBadge: true,
    },
    metaChannelLink: {
        enabled: true,
    },
    previewDelay: {
        preset: "normal",
        customMs: PREVIEW_DELAY_CUSTOM_DEFAULT,
    },
    guide: {
        enabled: true,
        surface: "drawer-only",
        presentation: "float",
        launcher: "native",
        openOnStart: false,
        width: "large",
        showFooter: false,
        miniGuide: { iconOnly: true },
        showMoreButton: true,
        showMoreDefault: true,
        entries: {
            hidden: {},
            order: [
                "shorts",
                "home",
                "subscriptions",
                "playlists",
                "myYouTube",
                "history",
                "watchLater",
                "likedVideos",
                "myChannel",
                "downloads",
                "myVideos",
                "ytPremium",
                "ytMusic",
                "ytKids",
                "ytLabs",
                "music",
                "live",
                "moviesShows",
                "reportHistory",
            ],
            groups: { hidden: {}, order: ["main", "myYouTube", "subscriptions", "discover", "moreFromYT", "system"] },
        },
    },
    feedChips: {
        enabled: true,
        activeColor: "red",
        activeColorHex: "#cc0000",
        inactiveColor: "red",
        inactiveColorHex: "#666666",
        layout: "collapse",
        chipSize: "standard",
        chipSizeCustom: CHIP_SIZE_CUSTOM_DEFAULT,
        align: "left",
    },
    historyChips: {
        enabled: true,
        activeColor: "red",
        activeColorHex: "#cc0000",
        inactiveColor: "red",
        inactiveColorHex: "#666666",
        layout: "collapse",
        chipSize: "standard",
        chipSizeCustom: CHIP_SIZE_CUSTOM_DEFAULT,
        align: "left",
    },
    watchChips: {
        enabled: true,
        activeColor: "red",
        activeColorHex: "#cc0000",
        inactiveColor: "red",
        inactiveColorHex: "#666666",
        layout: "stack",
        chipSize: "standard",
        chipSizeCustom: CHIP_SIZE_CUSTOM_DEFAULT,
        align: "left",
    },
    channelChips: {
        enabled: true,
        activeColor: "red",
        activeColorHex: "#cc0000",
        inactiveColor: "red",
        inactiveColorHex: "#666666",
        layout: "collapse",
        chipSize: "standard",
        chipSizeCustom: CHIP_SIZE_CUSTOM_DEFAULT,
        align: "left",
    },
    chipSettings: {
        mode: "separate",
        homeScroll: "sticky",
        uniform: {
            enabled: true,
            activeColor: "red",
            activeColorHex: "#cc0000",
            inactiveColor: "red",
            inactiveColorHex: "#666666",
            layout: "collapse",
            chipSize: "standard",
            chipSizeCustom: CHIP_SIZE_CUSTOM_DEFAULT,
            align: "left",
        },
    },
    startpage: { enabled: true, columnsPreset: "7", customColumns: 6, columnMode: "static", baseWidth: 1920 },
    history: {
        layout: "list",
        columns: HISTORY_COLUMNS_DEFAULT,
        showTitleIcon: false,
        showDayDivider: false,
        dayDividerColor: "gray",
        hideShorts: false,
        hideSecondary: false,
    },
    watchPage: {
        enabled: true,
        actionsAlign: "right",
        actionsGap: WATCH_ACTIONS_GAP_DEFAULT,
        hideLikeDislike: false,
        shareButton: "verstecken",
        saveButton: "verstecken",
        downloadButton: "verstecken",
        thanksButton: "verstecken",
        descriptionClickFold: true,
        descriptionLines: "3",
        chatReplayButton: false,
        cinemaExpanded: false,
    },
    watchSecondary: {
        enabled: true,
        layoutMode: "dynamic",
        width: WATCH_SECONDARY_NATIVE_WIDTH,
        widthUnit: "px",
        itemCount: WATCH_SECONDARY_ITEM_DEFAULT,
        itemCountMode: "static",
        itemBaseWidth: WATCH_SECONDARY_ITEM_REF_DEFAULT,
        extrasMode: "above",
        enforce: true,
        extraWidth: WATCH_SECONDARY_EXTRA_WIDTH_DEFAULT,
        extraWidthUnit: "px",
    },
    scrollToast: {
        enabled: true,
        top: true,
        bottom: true,
        behaviour: "scroll",
        hoverRange: "normal",
        timeout: "normal",
        style: "icon+text",
        surface: "minimal",
        color: "default",
        colorHex: "#cc0000",
        position: "right",
        size: "medium",
        sizeCustom: SCROLL_TOAST_SIZE_CUSTOM_DEFAULT,
        sizeCustomUnit: "px",
        edgeOffset: 16,
        shadow: "minimal",
        shadowSize: "minimal",
        tolerance: "off",
        toleranceCustom: SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT,
    },
    debug: { logLevel: "silent", autoOpen: false },
    gui: {
        backdropOpacity: 40,
        locale: "auto",
        autosaveDelayMs: AUTOSAVE_DELAY_DEFAULT,
    },
    system: { tweaksEnabled: true, anonymize: false, anonymizeBlur: ANONYMIZE_BLUR_DEFAULT },
};

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Persistence
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reads a dot-path from a nested object.
 *
 * @param root - The object to traverse.
 * @param path - Dot-notation path (e.g. "guide.entries.hidden").
 * @returns The value at the path, or undefined when a segment is missing/not an object.
 */
function getAtPath(root: unknown, path: string): unknown {
    let cur: unknown = root;
    for (const part of path.split(".")) {
        if (!isSettingsObject(cur)) return undefined;
        cur = cur[part];
    }
    return cur;
}

/**
 * Copies saved keys of the dynamic boolean record maps into the merged settings.
 *
 * ! Schema safety stays intact: only these allowlisted paths accept unknown keys, and only
 *   boolean values are copied (junk values are ignored). All other unknown keys are still
 *   dropped by the schema-driven merge.
 *
 * @param target - The merged settings object (mutated in place).
 * @param saved  - The persisted object.
 */
function mergeDynamicBooleanMaps(target: unknown, saved: unknown): void {
    for (const path of DYNAMIC_BOOLEAN_MAP_PATHS) {
        const savedMap = getAtPath(saved, path);
        const targetMap = getAtPath(target, path);
        if (!isSettingsObject(savedMap) || !isSettingsObject(targetMap)) continue;
        for (const [key, value] of Object.entries(savedMap)) {
            if (typeof value === "boolean") targetMap[key] = value;
        }
    }
}

/**
 * Deep-merges saved values over defaults, recursively to arbitrary depth.
 *
 * * Schema-driven: only keys that exist in the defaults survive, so unknown persisted keys are
 *   dropped and missing values fall back to the default.
 * * A saved scalar cannot replace a default object (the default object wins); arrays and scalars
 *   overwrite each other. `undefined` never overwrites a default.
 * * Dynamic boolean maps (DYNAMIC_BOOLEAN_MAP_PATHS) are merged explicitly — their keys do not
 *   exist in the defaults.
 *
 * @param defaults - The default object (drives which keys are valid).
 * @param saved    - The persisted object (may be partial / malformed).
 * @returns A new object of type T with defaults overridden by valid saved values.
 */
export function mergeWithDefaults<T>(defaults: T, saved: unknown): T {
    const out = mergeObjectWithDefaults(defaults as Record<string, unknown>, saved);
    mergeDynamicBooleanMaps(out, saved);
    return out as T;
}

/**
 * Recursive worker for {@link mergeWithDefaults} — walks the defaults' keys only.
 *
 * @param defaults - The default object at this depth (drives which keys are valid).
 * @param saved    - The persisted object at this depth (untrusted).
 * @returns A new object with defaults overridden by valid saved values.
 */
function mergeObjectWithDefaults(defaults: Record<string, unknown>, saved: unknown): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(defaults)) {
        const dv = defaults[key];
        const sv =
            saved &&
            typeof saved === "object" &&
            saved !== null &&
            (saved as Record<string, unknown>)[key] !== undefined
                ? (saved as Record<string, unknown>)[key]
                : undefined;
        if (dv && typeof dv === "object" && !Array.isArray(dv)) {
            // * Type conflict: a saved scalar cannot replace a default object.
            out[key] = mergeObjectWithDefaults(dv as Record<string, unknown>, sv && typeof sv === "object" ? sv : {});
        } else {
            // ! Leaf type conflict: a saved value whose JS type differs from the default is
            //   junk (hand-edited storage, remote adopt) and must never override the default
            //   — the leaf feeds validators/CSS (SEC-1). Arrays must stay arrays.
            const sameKind =
                sv !== undefined &&
                (Array.isArray(dv) ? Array.isArray(sv) : typeof sv === typeof dv && !Array.isArray(sv));
            out[key] = sameKind ? sv : dv;
        }
    }
    return out;
}

/**
 * Backward-compatible wrapper around {@link mergeWithDefaults}.
 *
 * * Kept for the import/export call sites that predate the consolidated merge; new code should
 *   call `mergeWithDefaults` directly. There is exactly one implementation.
 *
 * @param defaults - The default object (drives which keys are valid).
 * @param saved    - The persisted object (may be partial / malformed).
 * @returns A new object of type T with defaults overridden by valid saved values.
 */
export function deepMergeSettings<T>(defaults: T, saved: unknown): T {
    return mergeWithDefaults(defaults, saved);
}

/**
 * Type guard for a persisted/imported settings payload: a plain object, never null or an array.
 *
 * @param value - The parsed JSON value.
 * @returns True when the value can be deep-merged into the settings.
 */
export function isSettingsObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** YouTube's page root font size — `1rem = 10px` inside the injected UI. */
export const YT_ROOT_FONT_PX = 10;

/**
 * Converts a legacy unit-bearing spacing value to a numeric rem value.
 *
 * * Numbers are already normalized and pass through unchanged.
 * * `px` is converted with YouTube's 10px root font size; `rem`/unitless stay as-is.
 * * Anything else (em, %, garbage, empty) is not a valid legacy spacing value.
 *
 * @param raw - Persisted `styling.avatar.margin` / masthead spacing candidate.
 * @returns A finite rem number, or null when the value cannot be normalized.
 */
function toRemNumber(raw: unknown): number | null {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    if (typeof raw !== "string") return null;
    const match = /^\s*(\d*\.?\d+)\s*(px|rem)?\s*$/i.exec(raw);
    if (!match) return null;
    const n = Number(match[1]);
    if (!Number.isFinite(n)) return null;
    return match[2]?.toLowerCase() === "px" ? Number((n / YT_ROOT_FONT_PX).toFixed(4)) : n;
}

/**
 * Legacy `watchSecondary.width` enum values mapped to absolute pixel widths.
 *
 * * The nine presets stepped in 40 px from 322 to 642 px. `default` was YouTube's native
 *   402 px (no CSS override); under the absolute-width model it becomes an explicit
 *   402 px, because `0` now means "hide".
 */
const WATCH_SECONDARY_LEGACY_WIDTHS: Record<string, number> = {
    "322": 322,
    "362": 362,
    default: WATCH_SECONDARY_NATIVE_WIDTH,
    "442": 442,
    "482": 482,
    "522": 522,
    "562": 562,
    "602": 602,
    "642": 642,
};

/**
 * Migrates legacy settings in place:
 *
 * * Unit-bearing spacing strings (`styling.avatar.margin` + the three masthead spacings)
 *   become numeric rem values (design-contracts.md). Invalid/foreign units are deleted so the
 *   shipped default applies.
 * * The legacy global masthead gate (`styling.masthead.enabled`) is split into the five
 *   per-segment gates (design-contracts.md). A legacy gate of `false` → every not-yet-saved segment
 *   gate becomes `false`; `true`/absent → the shipped `true` defaults apply. The legacy
 *   key is always deleted so saved/imported payloads stay schema-clean.
 *
 * * The legacy auto-sync-badge mode enum (`original` / `integrated-start` / `integrated-end`)
 *   becomes `standard` / `integrated` / `integrated`. Unknown mode strings are deleted so the
 *   shipped default applies. This runs BEFORE the styling guard: imports and remote adopts
 *   call this function directly, and the badge key must migrate without a styling object.
 *
 * * The retired badge toggles collapse into their mode (design-contracts.md):
 *   `autoSyncBadge.enabled:false` / `hypeBadge.enabled:false` → `mode: "standard"`; the
 *   `enabled` and `iconSizeEm` keys are deleted. The whole `streamed` slice is deleted because
 *   streamed entries are always integrated while the badges zone is on. Runs BEFORE the
 *   styling guard (imports and remote adopts).
 *
 * * The legacy preview-delay pair (`enabled` boolean + numeric `delayMs` enum) becomes the
 *   five-state `previewDelay.preset` plus `previewDelay.customMs` (design-contracts.md). `enabled:false`
 *   or `delayMs:0` → `off`; the concrete preset values map to `short`/`normal`/`long`; every
 *   other number keeps its delay as `custom`. Unknown preset strings are deleted so the
 *   default applies. Runs BEFORE the styling guard (imports and remote adopts).
 *
 * * The legacy `dimWatched.enabled` boolean collapses into the brightness enum (design-contracts.md):
 *   `false` → `off`, `true` keeps the saved preset (or falls back to `medium`). Unknown
 *   brightness strings are deleted so the shipped default applies. Runs BEFORE the styling
 *   guard (imports and remote adopts).
 *
 * * The legacy `dimWatched.progressSteps` enum (`off`/`half`/`third`/`quarter`) becomes the
 *   step count 1–10: `off` → 1 ("1 Stufe", no graduation), `half` → 2, `third` → 3,
 *   `quarter` → 4. Numeric strings are coerced; unknown or out-of-range values are deleted so
 *   the default applies. Runs BEFORE the styling guard (imports and remote adopts).
 *
 * * The legacy secondary-column width enum (`watchSecondary.width`) becomes an absolute
 *   `watchSecondary.width` number plus `widthUnit` (design-contracts.md). The current-build
 *   `watchSecondary.offset` becomes `402 + offset` px. `0` is now "hide", so the old
 *   default follows to explicit 402 px instead of hiding the column. Also runs BEFORE
 *   the styling guard.
 *
 * * The legacy fixed unit-gap enum (`"Npx"`, 1–12) becomes `custom` plus the matching
 *   `viewsGapPx`/`dateGapPx` number (design-contracts.md). Runs BEFORE the styling guard.
 * * The views-icon boolean becomes a three-state enum (`standard` / `auge` / `hidden`):
 *   `true` → `auge`, `false` → `standard`. Unknown strings are deleted so the default
 *   applies. Runs BEFORE the styling guard (imports and remote adopts).
 * * Legacy typography preset strings (`titleSize`/`metaSize`/`metaSpacing`) and the older
 *   free-form rem keys (`titleFontSize`/`metaFontSize`/`metaPaddingTop`) become numeric rem
 *   values (design-contracts.md). Line-height keys are discarded — line-height is derived.
 *
 * @param saved - Parsed settings payload (mutated).
 * @returns Applied migration labels (empty when nothing matched).
 */
export function migrateLegacySettings(saved: Record<string, unknown>): string[] {
    const applied: string[] = [];

    // * MIGRATION dimWatched.enabled → brightness enum (design-contracts.md). The former boolean gate
    //   collapses into the single brightness control: false → "off", true keeps the saved
    //   preset (invalid/missing → "medium"). Runs BEFORE the styling guard so load, import
    //   and remote adopt all normalize the old shape; the legacy key is always deleted.
    if (isSettingsObject(saved.dimWatched)) {
        const dim = saved.dimWatched;
        const validBrightness = DIM_WATCHED_BRIGHTNESS_VALUES as readonly string[];
        if (typeof dim.enabled === "boolean") {
            if (!dim.enabled) {
                dim.brightness = "off";
            } else if (typeof dim.brightness !== "string" || !validBrightness.includes(dim.brightness)) {
                dim.brightness = "medium";
            }
            delete dim.enabled;
            applied.push("dimWatched.enabled→brightness");
        } else if (typeof dim.brightness === "string" && !validBrightness.includes(dim.brightness)) {
            delete dim.brightness;
            applied.push("dimWatched.brightness unknown→default");
        }
    }

    // * MIGRATION dimWatched.progressSteps enum (off/half/third/quarter) → step count 1..10.
    //   "off" was the no-graduation state and maps onto 1 ("1 Stufe"); the enum buckets keep
    //   their meaning: half → 2, third → 3, quarter → 4. Numeric strings from hand-edited
    //   imports are coerced, unknown/out-of-range values are deleted so the default applies.
    //   ! Runs BEFORE the styling guard (imports and remote adopts normalize too).
    if (isSettingsObject(saved.dimWatched)) {
        const dim = saved.dimWatched;
        const legacySteps: Record<string, number> = { off: 1, half: 2, third: 3, quarter: 4 };
        const validSteps = DIM_WATCHED_PROGRESS_STEP_VALUES as readonly number[];
        const raw = dim.progressSteps;
        if (typeof raw === "string") {
            const mapped = legacySteps[raw] ?? (/^[1-9]\d*$/.test(raw) ? Number(raw) : undefined);
            if (mapped !== undefined && validSteps.includes(mapped)) {
                dim.progressSteps = mapped;
                applied.push("dimWatched.progressSteps→count");
            } else {
                delete dim.progressSteps;
                applied.push("dimWatched.progressSteps invalid→default");
            }
        } else if (raw !== undefined && !(typeof raw === "number" && validSteps.includes(raw))) {
            delete dim.progressSteps;
            applied.push("dimWatched.progressSteps invalid→default");
        }
    }

    // * MIGRATION ChipSize native/normal → standard (design-contracts.md). Both old values
    //   rendered identically (YouTube's 32 px chip); they collapse into the single `standard`
    //   passthrough. Unknown values are deleted so the shipped default applies.
    //   ! Runs BEFORE the styling guard: imports and remote adopts must normalize too.
    const chipSlices: Array<Record<string, unknown>> = [];
    for (const key of ["feedChips", "historyChips", "watchChips", "channelChips"] as const) {
        const slice = saved[key];
        if (isSettingsObject(slice)) chipSlices.push(slice);
    }
    const savedChipSettings = saved.chipSettings;
    if (isSettingsObject(savedChipSettings) && isSettingsObject(savedChipSettings.uniform)) {
        chipSlices.push(savedChipSettings.uniform);
    }
    let chipSizeMigrated = false;
    let chipSizeDropped = false;
    for (const slice of chipSlices) {
        if (slice.chipSize === "native" || slice.chipSize === "normal") {
            slice.chipSize = "standard";
            chipSizeMigrated = true;
        } else if (
            typeof slice.chipSize === "string" &&
            !["small", "standard", "large", "custom"].includes(slice.chipSize)
        ) {
            delete slice.chipSize;
            chipSizeDropped = true;
        }
    }
    if (chipSizeMigrated) applied.push("chipSize native/normal→standard");
    if (chipSizeDropped) applied.push("chipSize unknown→default");

    // * MIGRATION fixed gap enum → custom + px number (design-contracts.md). Runs before the styling
    //   guard: textShorten may be present without a styling object.
    if (isSettingsObject(saved.textShorten)) {
        const textShorten = saved.textShorten;
        let gapChanged = false;
        for (const [gapKey, pxKey] of [
            ["viewsGap", "viewsGapPx"],
            ["dateGap", "dateGapPx"],
        ] as const) {
            const raw = textShorten[gapKey];
            if (typeof raw !== "string") continue;
            const match = /^(\d+)px$/.exec(raw);
            if (!match) continue;
            const px = Number(match[1]);
            textShorten[gapKey] = "custom";
            const existing = textShorten[pxKey];
            if (typeof existing !== "number" || !Number.isFinite(existing)) {
                textShorten[pxKey] = Math.min(UNIT_GAP_PX_MAX, Math.max(UNIT_GAP_PX_MIN, px));
            }
            gapChanged = true;
        }
        if (gapChanged) applied.push("textShorten gap→custom+px");
    }

    // * MIGRATION shortenViews boolean → views.decimals off sentinel. The former master switch
    //   collapses into the decimals control: false becomes "off" (-1), true keeps the saved
    //   decimal count. Runs BEFORE the styling guard so load/import/remote-adopt all normalize
    //   the old shape; the legacy key is always deleted.
    if (isSettingsObject(saved.textShorten) && "shortenViews" in saved.textShorten) {
        const textShorten = saved.textShorten;
        if (textShorten.shortenViews === false) {
            const views = isSettingsObject(textShorten.views) ? textShorten.views : (textShorten.views = {});
            views.decimals = VIEWS_DECIMALS_OFF;
            applied.push("textShorten.shortenViews→views.decimals(off)");
        } else {
            applied.push("textShorten.shortenViews removed");
        }
        delete textShorten.shortenViews;
    }

    // * MIGRATION views icon boolean → three-state enum (standard/auge/hidden). Runs BEFORE
    //   the styling guard: imports and remote adopts call this function directly, and the
    //   icon key must migrate without a styling object. `true` keeps the shipped eye icon,
    //   `false` becomes the native passthrough.
    const legacyTextShorten = saved.textShorten;
    if (isSettingsObject(legacyTextShorten) && isSettingsObject(legacyTextShorten.icons)) {
        const icons = legacyTextShorten.icons;
        if (typeof icons.viewsIcon === "boolean") {
            icons.viewsIcon = icons.viewsIcon ? "auge" : "standard";
            applied.push("textShorten.icons.viewsIcon→auge/standard");
        } else if (
            typeof icons.viewsIcon === "string" &&
            !VIEWS_ICON_MODES.includes(icons.viewsIcon as ViewsIconMode)
        ) {
            delete icons.viewsIcon;
            applied.push("textShorten.icons.viewsIcon unknown→default");
        }
    }

    // * MIGRATION auto-sync-badge mode enum → standard/hidden/integrated and the retired
    //   enabled/iconSizeEm keys → mode-only (design-contracts.md). A disabled badge is the standard
    //   mode; the size keys have no replacement (the chip icon is fixed at 1em).
    if (isSettingsObject(saved.autoSyncBadge)) {
        const badge = saved.autoSyncBadge;
        if (badge.enabled === false) {
            badge.mode = "standard";
            applied.push("autoSyncBadge.enabled→standard");
        }
        if ("enabled" in badge) {
            delete badge.enabled;
            applied.push("autoSyncBadge.enabled removed");
        }
        if ("iconSizeEm" in badge) {
            delete badge.iconSizeEm;
            applied.push("autoSyncBadge.iconSizeEm removed");
        }
        if (typeof badge.mode === "string") {
            const map: Record<string, string> = {
                original: "standard",
                "integrated-start": "integrated",
                "integrated-end": "integrated",
            };
            if (badge.mode in map) {
                badge.mode = map[badge.mode];
                applied.push("autoSyncBadge mode→standard/hidden/integrated");
            } else if (!["standard", "hidden", "integrated"].includes(badge.mode)) {
                delete badge.mode;
                applied.push("autoSyncBadge unknown mode→default");
            }
        }
    }

    // * MIGRATION hype-badge enabled/iconSizeEm → mode-only (design-contracts.md). A disabled badge is
    //   the standard mode; the size keys have no replacement (fixed 1em).
    if (isSettingsObject(saved.hypeBadge)) {
        const badge = saved.hypeBadge;
        if (badge.enabled === false) {
            badge.mode = "standard";
            applied.push("hypeBadge.enabled→standard");
        }
        if ("enabled" in badge) {
            delete badge.enabled;
            applied.push("hypeBadge.enabled removed");
        }
        if ("iconSizeEm" in badge) {
            delete badge.iconSizeEm;
            applied.push("hypeBadge.iconSizeEm removed");
        }
        if (typeof badge.mode === "string" && !["standard", "hidden", "integrated"].includes(badge.mode)) {
            delete badge.mode;
            applied.push("hypeBadge unknown mode→default");
        }
    }

    // * MIGRATION streamed slice retired (design-contracts.md). Streamed entries are always integrated
    //   while the badges zone is on; there is no dedicated mode or size.
    if ("streamed" in saved) {
        delete saved.streamed;
        applied.push("streamed retired");
    }

    // * MIGRATION watchSecondary offset/enum → absolute width + unit (design-contracts.md). Runs
    //   BEFORE the styling guard: imports and remote adopts must migrate without styling.
    if (isSettingsObject(saved.watchSecondary)) {
        const secondary = saved.watchSecondary;
        const hasUnit =
            typeof secondary.widthUnit === "string" &&
            (WATCH_SECONDARY_UNITS as readonly string[]).includes(secondary.widthUnit);
        const hasWidth = typeof secondary.width === "number" && Number.isFinite(secondary.width);
        if (!(hasUnit && hasWidth)) {
            if (typeof secondary.offset === "number" && Number.isFinite(secondary.offset)) {
                secondary.width = WATCH_SECONDARY_NATIVE_WIDTH + secondary.offset;
                secondary.widthUnit = "px";
                applied.push("watchSecondary.offset→width");
            } else if (typeof secondary.width === "string" && secondary.width in WATCH_SECONDARY_LEGACY_WIDTHS) {
                secondary.width = WATCH_SECONDARY_LEGACY_WIDTHS[secondary.width];
                secondary.widthUnit = "px";
                applied.push("watchSecondary.width enum→absolute");
            } else if (hasWidth) {
                secondary.widthUnit = "px";
                applied.push("watchSecondary.widthUnit→px");
            } else {
                delete secondary.width;
                delete secondary.widthUnit;
                applied.push("watchSecondary invalid→default");
            }
        }
        delete secondary.offset;
    }

    // * MIGRATION retired guide modes (one-time, runs for load, import and remote adopt).
    //   - surface custom-shell  → drawer-only (the shell added no surface behavior)
    //   - presentation popup    → float (float is the only overlay presentation now)
    //   - guide.shell           → removed (only custom-shell consumed it)
    //   ! Runs BEFORE the styling guard so a guide-only import is normalized too.
    if (isSettingsObject(saved.guide)) {
        const guide = saved.guide;
        if (guide.surface === "custom-shell") {
            guide.surface = "drawer-only";
            applied.push("guide.surface custom-shell→drawer-only");
        }
        if (guide.presentation === "popup") {
            guide.presentation = "float";
            applied.push("guide.presentation popup→float");
        }
        if ("shell" in guide) {
            delete guide.shell;
            applied.push("guide.shell removed");
        }
    }

    // * MIGRATION previewDelay enabled/delayMs → preset (+ customMs). The old pair encoded the
    //   same "off" twice (`enabled:false` and `delayMs:0`) and the flat enum could not express
    //   a free delay. Values outside the preset table keep their exact delay as `custom`.
    //   ! Runs BEFORE the styling guard: imports and remote adopts must migrate without styling.
    if (isSettingsObject(saved.previewDelay)) {
        const previewDelay = saved.previewDelay;
        const hasValidPreset = isPreviewDelayPreset(previewDelay.preset);
        const hasLegacyKey = "enabled" in previewDelay || "delayMs" in previewDelay;
        const rawDelay = previewDelay.delayMs;
        if (!hasValidPreset && hasLegacyKey) {
            let preset: PreviewDelayPreset;
            let usedCustom = false;
            if (previewDelay.enabled === false || rawDelay === 0) {
                preset = "off";
            } else if (typeof rawDelay !== "number" || !Number.isFinite(rawDelay)) {
                // * Legacy enabled:true without a numeric delay — the old default applied.
                preset = "normal";
            } else {
                const match = (
                    Object.keys(PREVIEW_DELAY_PRESET_MS) as Array<keyof typeof PREVIEW_DELAY_PRESET_MS>
                ).find((key) => key !== "off" && PREVIEW_DELAY_PRESET_MS[key] === rawDelay);
                if (match) {
                    preset = match;
                } else {
                    preset = "custom";
                    usedCustom = true;
                    previewDelay.customMs = Math.min(
                        PREVIEW_DELAY_CUSTOM_MAX,
                        Math.max(PREVIEW_DELAY_CUSTOM_MIN, rawDelay),
                    );
                }
            }
            previewDelay.preset = preset;
            applied.push(`previewDelay enabled/delayMs→preset${usedCustom ? "+custom" : ""}`);
        } else if (!hasValidPreset && previewDelay.preset !== undefined) {
            delete previewDelay.preset;
            applied.push("previewDelay.preset unknown→default");
        }

        // * Sanitize the sibling custom value regardless of the active preset so a retained
        //   custom delay can never smuggle a junk value into the schema.
        if ("customMs" in previewDelay) {
            const customMs = previewDelay.customMs;
            if (typeof customMs !== "number" || !Number.isFinite(customMs)) {
                delete previewDelay.customMs;
                applied.push("previewDelay.customMs invalid→default");
            } else {
                previewDelay.customMs = Math.min(
                    PREVIEW_DELAY_CUSTOM_MAX,
                    Math.max(PREVIEW_DELAY_CUSTOM_MIN, customMs),
                );
            }
        }

        // * Legacy keys are always removed so saved/imported payloads stay schema-clean.
        delete previewDelay.enabled;
        delete previewDelay.delayMs;
    }

    // * MIGRATION ads flat → nested groups, interim group `enabled` → three-state `mode`, and the
    //   membership split (`ads.promo.hideMemberOnly` + `watchPage.hideMemberButton` → `ads.membership`).
    //   - v1 flat: booleans directly under `ads` (no group objects). Map into the matching group;
    //     `granular` preserves the old behavior exactly (there was no group gate).
    //   - v2 nested: each group carried a boolean `enabled`. `false` → `show`; `true` → `hide`
    //     when every effective flag is true, `show` when every flag is false, else `granular`.
    //   - membership: derive the effective old member-only state (promo gate/flag or legacy
    //     `enabled`) and join-button state (`watchPage.enabled` + `hideMemberButton`), then pick
    //     `hide`/`show`/`granular`. Both legacy keys are always removed.
    //   - A valid saved `mode` always wins; unknown mode strings are deleted so the default applies.
    //   ! Runs BEFORE the styling guard: imports and remote adopts must migrate without styling.
    const watchPage = isSettingsObject(saved.watchPage) ? saved.watchPage : null;
    let ads = isSettingsObject(saved.ads) ? saved.ads : null;
    // * A partial import may only carry the legacy join-button key; create the ads object so the
    //   migrated value is not lost to the deep merge.
    if (!ads && watchPage !== null && "hideMemberButton" in watchPage) {
        ads = {};
        saved.ads = ads;
    }
    if (ads) {
        const flatFlags = [
            "hidePremiumBanner",
            "hideBigScreenAds",
            "hideMemberOnly",
            "hideDiscoverSection",
            "hideShortsShelf",
            "hideGameShelves",
            "hideDynamicGameShelves",
            "hidePlayablesShelf",
            "hideContinueWatchingShelf",
            "hideInlineSurvey",
        ] as const;
        const hasFlatFlag = flatFlags.some((key) => typeof ads[key] === "boolean");
        const hasNested = !!ads.promo || !!ads.shelves || !!ads.survey || !!ads.membership;
        if (hasFlatFlag && !hasNested) {
            applied.push("ads flat→nested groups");
            const b = (key: string): boolean | undefined =>
                typeof ads[key] === "boolean" ? (ads[key] as boolean) : undefined;
            ads.promo = {
                mode: "granular",
                hidePremiumBanner: b("hidePremiumBanner") ?? true,
                hideBigScreenAds: b("hideBigScreenAds") ?? true,
                hideMemberOnly: b("hideMemberOnly") ?? true,
            };
            ads.shelves = {
                mode: "granular",
                hideDiscoverSection: b("hideDiscoverSection") ?? false,
                hideShortsShelf: b("hideShortsShelf") ?? false,
                hideGameShelves: b("hideGameShelves") ?? false,
                hideDynamicGameShelves: b("hideDynamicGameShelves") ?? false,
                hidePlayablesShelf: b("hidePlayablesShelf") ?? false,
                hideContinueWatchingShelf: b("hideContinueWatchingShelf") ?? false,
            };
            ads.survey = {
                mode: "granular",
                hideInlineSurvey: b("hideInlineSurvey") ?? true,
            };
            for (const key of flatFlags) delete ads[key];
        }

        const validModes = ADS_GROUP_MODES as readonly string[];
        const promo = isSettingsObject(ads.promo) ? ads.promo : null;
        const promoFlag = promo && typeof promo.hideMemberOnly === "boolean" ? promo.hideMemberOnly : true;
        let memberHidden = true;
        if (promo) {
            if (typeof promo.mode === "string" && validModes.includes(promo.mode)) {
                memberHidden = adsHides(promo.mode as AdsGroupMode, promoFlag);
            } else if (promo.enabled === false) {
                memberHidden = false;
            } else if (promo.enabled === true) {
                memberHidden = promoFlag;
            }
        }
        const joinHidden = watchPage ? watchPage.enabled !== false && watchPage.hideMemberButton !== false : true;

        if (!isSettingsObject(ads.membership)) {
            ads.membership = {
                mode: memberHidden === joinHidden ? (memberHidden ? "hide" : "show") : "granular",
                hideMemberOnly: memberHidden,
                hideMemberButton: joinHidden,
            };
            applied.push("ads membership split");
        }
        if (promo) delete promo.hideMemberOnly;
        if (watchPage) delete watchPage.hideMemberButton;

        const membership = ads.membership;
        if (isSettingsObject(membership) && membership.mode !== undefined) {
            if (typeof membership.mode !== "string" || !validModes.includes(membership.mode)) {
                delete membership.mode;
                applied.push("ads.membership.mode unknown→default");
            }
        }

        const groupFlags: Record<string, readonly string[]> = {
            promo: ["hidePremiumBanner", "hideBrandVideoPromo", "hideBigScreenAds"],
            shelves: [
                "hideDiscoverSection",
                "hideShortsShelf",
                "hideGameShelves",
                "hideDynamicGameShelves",
                "hidePlayablesShelf",
                "hideContinueWatchingShelf",
                "hideMixShelves",
            ],
            survey: ["hideInlineSurvey", "hideRecommendationSurvey"],
        };
        for (const [groupKey, flags] of Object.entries(groupFlags)) {
            if (!isSettingsObject(ads[groupKey])) continue;
            const group = ads[groupKey] as Record<string, unknown>;
            const hasValidMode = typeof group.mode === "string" && validModes.includes(group.mode);
            if (typeof group.enabled === "boolean") {
                if (!hasValidMode) {
                    if (group.enabled === false) {
                        group.mode = "show";
                    } else {
                        const defaults = DEFAULT_SETTINGS.ads[
                            groupKey as keyof typeof DEFAULT_SETTINGS.ads
                        ] as unknown as Record<string, unknown>;
                        const effective = flags.map((flag) => {
                            const savedFlag = group[flag];
                            return typeof savedFlag === "boolean" ? savedFlag : defaults[flag] === true;
                        });
                        group.mode = effective.every(Boolean)
                            ? "hide"
                            : effective.every((value) => !value)
                              ? "show"
                              : "granular";
                    }
                }
                delete group.enabled;
                applied.push(`ads.${groupKey}.enabled→mode`);
            } else if (group.mode !== undefined && !hasValidMode) {
                delete group.mode;
                applied.push(`ads.${groupKey}.mode unknown→default`);
            }
        }
    }

    const styling = saved.styling;
    if (!isSettingsObject(styling)) return applied;

    // * MIGRATION unit-bearing spacing strings → numeric rem (design-contracts.md). This must run
    //   BEFORE the masthead legacy-gate handling, which may return early.
    let spacingChanged = false;
    const avatar = styling.avatar;
    if (isSettingsObject(avatar) && typeof avatar.margin === "string") {
        const normalized = toRemNumber(avatar.margin);
        if (normalized === null) delete avatar.margin;
        else avatar.margin = normalized;
        spacingChanged = true;
    }
    const masthead = styling.masthead;
    if (isSettingsObject(masthead)) {
        for (const key of ["logoSpacing", "buttonSpacing", "rightSpacing"] as const) {
            const current = masthead[key];
            if (typeof current !== "string") continue;
            const normalized = toRemNumber(current);
            if (normalized === null) delete masthead[key];
            else masthead[key] = normalized;
            spacingChanged = true;
        }
    }
    if (spacingChanged) applied.push("styling spacing→rem numbers");

    // * MIGRATION typography preset strings / free-form rem → numeric rem (design-contracts.md).
    //   The preset→rem maps are the values the old grid-styling maps used, so the rendered
    //   result of a migrated install is identical. Line-height is derived now, so the old
    //   `*LineHeight` keys are discarded.
    const typographyPresets: [string, Record<string, number>][] = [
        ["titleSize", { xsmall: 1.1, small: 1.2, medium: 1.35, large: 1.5, xlarge: 1.65 }],
        ["metaSize", { xsmall: 1.0, small: 1.08, medium: 1.15, large: 1.25, xlarge: 1.35 }],
        ["metaSpacing", { tight: 0.35, normal: 0.65, relaxed: 0.95 }],
    ];
    let typographyChanged = false;
    for (const [key, map] of typographyPresets) {
        const current = styling[key];
        if (typeof current !== "string") continue;
        if (current in map) styling[key] = map[current];
        else delete styling[key];
        typographyChanged = true;
    }
    for (const [legacyKey, targetKey] of [
        ["titleFontSize", "titleSize"],
        ["metaFontSize", "metaSize"],
        ["metaPaddingTop", "metaSpacing"],
    ] as const) {
        if (!(legacyKey in styling)) continue;
        const normalized = toRemNumber(styling[legacyKey]);
        if (typeof styling[targetKey] !== "number") {
            if (normalized === null) delete styling[targetKey];
            else styling[targetKey] = normalized;
        }
        delete styling[legacyKey];
        typographyChanged = true;
    }
    for (const obsolete of ["titleLineHeight", "metaLineHeight", "titleMarginLeft", "titleMarginRight"]) {
        if (!(obsolete in styling)) continue;
        delete styling[obsolete];
        typographyChanged = true;
    }
    if (typographyChanged) applied.push("styling typography→rem numbers");

    // * MIGRATION hideLogo boolean → logoMode enum. Must run before the legacy masthead-gate
    //   early return so a saved hideLogo is always rewritten.
    if (isSettingsObject(masthead) && "hideLogo" in masthead) {
        if (!("logoMode" in masthead)) {
            masthead.logoMode = masthead.hideLogo === true ? "hide" : "default";
            applied.push("masthead.hideLogo→logoMode");
        }
        delete masthead.hideLogo;
    }

    if (!isSettingsObject(masthead) || !("enabled" in masthead)) return applied;
    if (masthead.enabled === false) {
        for (const gate of MASTHEAD_SEGMENT_GATES) {
            if (!(gate in masthead)) masthead[gate] = false;
        }
    }
    delete masthead.enabled;
    applied.push("masthead.enabled→segment gates");
    return applied;
}

/**
 * Normalizes the persisted autosave debounce.
 *
 * * Junk values (hand-edited imports, legacy profiles) must not turn into a 0 ms timer or a
 *   never-firing timer — fall back to the shipped default instead of clamping, so the value
 *   stays a canonical step.
 *
 * @param value - Raw `gui.autosaveDelayMs` candidate.
 * @returns A finite delay within AUTOSAVE_DELAY_MIN–AUTOSAVE_DELAY_MAX, or the default.
 */
export function sanitizeAutosaveDelay(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return AUTOSAVE_DELAY_DEFAULT;
    if (value < AUTOSAVE_DELAY_MIN || value > AUTOSAVE_DELAY_MAX) {
        log.warn(SCOPES.SETTINGS, "autosaveDelayMs out of range — using default", { value });
        return AUTOSAVE_DELAY_DEFAULT;
    }
    return value;
}

/** Masthead spacing display-unit keys (design-contracts.md). */
export const SPACING_UNIT_KEYS = ["logoSpacingUnit", "buttonSpacingUnit", "rightSpacingUnit"] as const;

/**
 * Normalizes the display/storage unit fields and numeric styling leaves.
 *
 * * Spacing/typography: only `rem`/`px` are valid; junk falls back to the canonical `rem`.
 *   The stored numbers are untouched — the unit only changes the panel notation (design-contracts.md/0044).
 * * Secondary column: only `px`/`rem`/`vw` are valid; junk falls back to `px` (design-contracts.md).
 *   An unknown layout mode falls back to `dynamic` (the no-override default); an unknown
 *   extras placement falls back to `above` (the tab-view default).
 * * Typography numbers and the custom gap pixel values are clamped to their catalog ranges so
 *   hand-edited/remote junk can never emit an out-of-range CSS value (design-contracts.md).
 * * Scroll-toast: position/size/unit enums fall back to `right`/`medium`/`px`; custom height,
 *   edge offset and jump overlap clamp to their catalog ranges.
 *
 * @param settings - The merged settings object (mutated in place).
 */
export function sanitizeUnitFields(settings: Settings): void {
    const unit = (value: unknown): SpacingUnit => (value === "px" ? "px" : "rem");
    settings.styling.avatar.marginUnit = unit(settings.styling.avatar.marginUnit);
    settings.styling.titleSizeUnit = unit(settings.styling.titleSizeUnit);
    settings.styling.metaSizeUnit = unit(settings.styling.metaSizeUnit);
    settings.styling.metaSpacingUnit = unit(settings.styling.metaSpacingUnit);
    for (const key of SPACING_UNIT_KEYS) {
        settings.styling.masthead[key] = unit(settings.styling.masthead[key]);
    }
    const widthUnit = settings.watchSecondary.widthUnit;
    settings.watchSecondary.widthUnit = (WATCH_SECONDARY_UNITS as readonly string[]).includes(widthUnit)
        ? widthUnit
        : "px";
    const layoutMode = settings.watchSecondary.layoutMode;
    settings.watchSecondary.layoutMode = (WATCH_SECONDARY_LAYOUT_MODES as readonly string[]).includes(layoutMode)
        ? layoutMode
        : "dynamic";
    const extrasMode = settings.watchSecondary.extrasMode;
    settings.watchSecondary.extrasMode = (WATCH_SECONDARY_EXTRAS_MODES as readonly string[]).includes(extrasMode)
        ? extrasMode
        : "above";
    const itemCountMode = settings.watchSecondary.itemCountMode;
    settings.watchSecondary.itemCountMode = (WATCH_SECONDARY_ITEM_COUNT_MODES as readonly string[]).includes(
        itemCountMode,
    )
        ? itemCountMode
        : "static";
    const itemCount = settings.watchSecondary.itemCount;
    settings.watchSecondary.itemCount =
        typeof itemCount === "number" && Number.isFinite(itemCount)
            ? Math.min(WATCH_SECONDARY_ITEM_MAX, Math.max(WATCH_SECONDARY_ITEM_MIN, Math.round(itemCount)))
            : WATCH_SECONDARY_ITEM_DEFAULT;
    const itemBaseWidth = settings.watchSecondary.itemBaseWidth;
    settings.watchSecondary.itemBaseWidth =
        typeof itemBaseWidth === "number" && Number.isFinite(itemBaseWidth) && itemBaseWidth > 0
            ? Math.round(itemBaseWidth)
            : WATCH_SECONDARY_ITEM_REF_DEFAULT;

    /** Clamps a numeric leaf into [min, max]; non-finite values fall back to the default. */
    const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
        if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
        return Number(Math.min(max, Math.max(min, value)).toFixed(2));
    };
    settings.styling.titleSize = clamp(
        settings.styling.titleSize,
        TITLE_SIZE_MIN,
        TITLE_SIZE_MAX,
        DEFAULT_SETTINGS.styling.titleSize,
    );
    settings.styling.metaSize = clamp(
        settings.styling.metaSize,
        META_SIZE_MIN,
        META_SIZE_MAX,
        DEFAULT_SETTINGS.styling.metaSize,
    );
    settings.styling.metaSpacing = clamp(
        settings.styling.metaSpacing,
        META_SPACING_MIN,
        META_SPACING_MAX,
        DEFAULT_SETTINGS.styling.metaSpacing,
    );
    settings.textShorten.viewsGapPx = Math.round(
        clamp(settings.textShorten.viewsGapPx, UNIT_GAP_PX_MIN, UNIT_GAP_PX_MAX, UNIT_GAP_PX_DEFAULT),
    );
    settings.textShorten.dateGapPx = Math.round(
        clamp(settings.textShorten.dateGapPx, UNIT_GAP_PX_MIN, UNIT_GAP_PX_MAX, UNIT_GAP_PX_DEFAULT),
    );
    settings.watchPage.actionsGap = Math.round(
        clamp(settings.watchPage.actionsGap, WATCH_ACTIONS_GAP_MIN, WATCH_ACTIONS_GAP_MAX, WATCH_ACTIONS_GAP_DEFAULT),
    );
    // * Junk decimals (hand-edited imports, remote adopts) must not reach Math.pow/toFixed —
    //   the off sentinel and 0/1/2 are the only valid stored values.
    if (!(VIEWS_DECIMALS_VALUES as readonly number[]).includes(settings.textShorten.views.decimals)) {
        settings.textShorten.views.decimals = DEFAULT_SETTINGS.textShorten.views.decimals;
    }
    for (const slice of [
        settings.feedChips,
        settings.historyChips,
        settings.watchChips,
        settings.channelChips,
        settings.chipSettings.uniform,
    ]) {
        slice.chipSizeCustom = Math.round(
            clamp(slice.chipSizeCustom, CHIP_SIZE_CUSTOM_MIN, CHIP_SIZE_CUSTOM_MAX, CHIP_SIZE_CUSTOM_DEFAULT),
        );
    }
    // * Home chip-bar scroll behaviour is a top-level enum (not part of the shared slices);
    //   junk values from hand-edited imports fall back to the shipped sticky default.
    if (settings.chipSettings.homeScroll !== "sticky" && settings.chipSettings.homeScroll !== "scroll") {
        settings.chipSettings.homeScroll = DEFAULT_SETTINGS.chipSettings.homeScroll;
    }
    // * Scroll-toast: enum leaves fall back to the shipped anchor/size/unit; numeric leaves
    //   clamp so hand-edited imports can never emit an absurd chip size or edge offset. The
    //   custom-height bounds apply numerically in the ACTIVE unit (storage-unit semantics).
    const toast = settings.scrollToast;
    toast.position = (SCROLL_TOAST_POSITIONS as readonly string[]).includes(toast.position)
        ? toast.position
        : DEFAULT_SETTINGS.scrollToast.position;
    toast.size = (SCROLL_TOAST_SIZES as readonly string[]).includes(toast.size)
        ? toast.size
        : DEFAULT_SETTINGS.scrollToast.size;
    toast.sizeCustomUnit = (SCROLL_TOAST_SIZE_UNITS as readonly string[]).includes(toast.sizeCustomUnit)
        ? toast.sizeCustomUnit
        : "px";
    toast.surface = (SCROLL_TOAST_SURFACES as readonly string[]).includes(toast.surface)
        ? toast.surface
        : DEFAULT_SETTINGS.scrollToast.surface;
    toast.shadow = (SCROLL_TOAST_SHADOWS as readonly string[]).includes(toast.shadow)
        ? toast.shadow
        : DEFAULT_SETTINGS.scrollToast.shadow;
    toast.shadowSize = (SCROLL_TOAST_SHADOW_SIZES as readonly string[]).includes(toast.shadowSize)
        ? toast.shadowSize
        : DEFAULT_SETTINGS.scrollToast.shadowSize;
    toast.sizeCustom = clamp(
        toast.sizeCustom,
        SCROLL_TOAST_SIZE_CUSTOM_MIN,
        SCROLL_TOAST_SIZE_CUSTOM_MAX,
        SCROLL_TOAST_SIZE_CUSTOM_DEFAULT,
    );
    toast.edgeOffset = Math.round(
        clamp(
            toast.edgeOffset,
            SCROLL_TOAST_EDGE_OFFSET_MIN,
            SCROLL_TOAST_EDGE_OFFSET_MAX,
            DEFAULT_SETTINGS.scrollToast.edgeOffset,
        ),
    );
    toast.tolerance = (SCROLL_TOAST_TOLERANCES as readonly string[]).includes(toast.tolerance)
        ? toast.tolerance
        : DEFAULT_SETTINGS.scrollToast.tolerance;
    toast.toleranceCustom = clamp(
        toast.toleranceCustom,
        SCROLL_TOAST_TOLERANCE_CUSTOM_MIN,
        SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
        SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT,
    );
    // ! SEC: the anonymize blur is interpolated straight into the stylesheet
    //   (`filter: blur(<value>px)`). Clamp at the boundary like every other CSS-feeding
    //   numeric leaf so a hand-edited/remote string or out-of-range value can never emit
    //   broken/foreign CSS.
    settings.system.anonymizeBlur = clamp(
        settings.system.anonymizeBlur,
        ANONYMIZE_BLUR_MIN,
        ANONYMIZE_BLUR_MAX,
        ANONYMIZE_BLUR_DEFAULT,
    );
    // * Cosmetic spacing/opacity leaves also reach CSS interpolations — clamp to the catalog
    //   ranges (no injection vector, but a hand-edited 999999 would wreck the layout).
    settings.styling.avatar.margin = clamp(
        settings.styling.avatar.margin,
        0,
        5,
        DEFAULT_SETTINGS.styling.avatar.margin,
    );
    settings.styling.masthead.logoSpacing = clamp(
        settings.styling.masthead.logoSpacing,
        0,
        5,
        DEFAULT_SETTINGS.styling.masthead.logoSpacing,
    );
    settings.styling.masthead.buttonSpacing = clamp(
        settings.styling.masthead.buttonSpacing,
        0,
        2,
        DEFAULT_SETTINGS.styling.masthead.buttonSpacing,
    );
    settings.styling.masthead.rightSpacing = clamp(
        settings.styling.masthead.rightSpacing,
        0,
        5,
        DEFAULT_SETTINGS.styling.masthead.rightSpacing,
    );
    settings.styling.masthead.toprowOpacityIdle = Math.round(
        clamp(settings.styling.masthead.toprowOpacityIdle, 0, 100, DEFAULT_SETTINGS.styling.masthead.toprowOpacityIdle),
    );
    settings.styling.masthead.toprowAnimSpeed = Math.round(
        clamp(settings.styling.masthead.toprowAnimSpeed, 0, 1000, DEFAULT_SETTINGS.styling.masthead.toprowAnimSpeed),
    );
}

/** Outcome of a persisted-settings read — `ok=false` means the stored value is NOT trustworthy. */
export interface SettingsReadResult {
    ok: boolean;
    settings: Settings;
    /** Human-readable failure reason (absent when ok). */
    error?: string;
}

/**
 * Reads the persisted `debug.logLevel` directly from GM storage without a full settings load.
 *
 * Used at boot to apply the stored level BEFORE `loadSettings()` runs, so settings-load and
 * migration logs are visible when the user selected debug/info. Never throws — corrupt storage
 * falls back to "silent" (loadSettings reports the corruption once it runs).
 *
 * @returns The stored level label, or "silent" when absent/invalid.
 */
export function readStoredLogLevel(): SettingsLogLevel {
    try {
        const raw = GM_getValue(SETTINGS_KEY, "{}");
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        const label = (parsed as { debug?: { logLevel?: unknown } } | null)?.debug?.logLevel;
        // * Own-property guard: prototype keys ("toString", "__proto__") are not levels.
        if (typeof label === "string" && Object.hasOwn(LOG_LEVELS, label)) return label as SettingsLogLevel;
    } catch {
        // * Handled (and logged) by loadSettings — keep the pre-read silent.
    }
    return "silent";
}

/**
 * Applies every payload-based legacy migration to a stored/imported settings object.
 *
 * * Shared by load, import and remote-adopt. Before this extraction the payload migrations
 *   only ran in `loadSettingsResult`, so importing an old export silently dropped those keys
 *   (schema-driven merge discards unknown ones) or produced a display ≠ effect state
 *   (e.g. `titleMaxLines: 3` as a number).
 * ! The only load-specific migration (`ytTweaksEnabled` GM key) intentionally stays in
 *   `loadSettingsResult` — it reads a separate storage key, not the payload.
 *
 * @param saved - The parsed settings payload (mutated in place).
 * @returns The applied migration labels, for logging.
 */
export function migrateStoredPayload(saved: Record<string, unknown>): string[] {
    const applied: string[] = [];

    // * MIGRATION highlightUnseen → dimWatched (one-time, if dimWatched is not yet saved).
    //   The old enabled flag maps onto brightness (false → "off", true → saved preset or
    //   "medium"); colorSource/fixedColor are discarded, dimColor default "black".
    if (saved.highlightUnseen && !saved.dimWatched) {
        applied.push("highlightUnseen→dimWatched");
        const old = saved.highlightUnseen as Record<string, unknown>;
        const oldBrightness = typeof old.brightness === "string" ? old.brightness : "";
        const validBrightness = DIM_WATCHED_BRIGHTNESS_VALUES as readonly string[];
        let brightness: DimWatchedBrightness = "off";
        if (Boolean(old.enabled)) {
            brightness = validBrightness.includes(oldBrightness) ? (oldBrightness as DimWatchedBrightness) : "medium";
        }
        saved.dimWatched = { brightness };
        delete saved.highlightUnseen;
    }

    // * MIGRATION menuSidebarMode → guide.launcher + guide.surface (one-time, if
    //   styling.masthead.menuSidebarMode is still saved).
    //   The old 3-mode enum is split into two strictly separated settings:
    //   - guide.launcher: controls only the hamburger icon.
    //   - guide.surface: controls only the sidebar pane.
    //   Mapping:
    //     standard → launcher=native, surface=standard
    //     hidden   → launcher=hidden, surface=hidden
    //     toggle   → launcher=native, surface=drawer-only, presentation=float
    //     minimal  → launcher=native, surface=drawer-only, presentation=float (Legacy)
    if (saved.styling && typeof saved.styling === "object") {
        const styling = saved.styling as Record<string, unknown>;
        const masthead = styling.masthead as Record<string, unknown> | undefined;
        if (masthead && typeof masthead.menuSidebarMode === "string") {
            applied.push("menuSidebarMode→guide.launcher+guide.surface");
            const oldMode = masthead.menuSidebarMode;
            const savedGuideRaw = saved.guide;
            const savedGuide = isSettingsObject(savedGuideRaw) ? savedGuideRaw : {};
            if (typeof savedGuide.surface !== "string" && typeof savedGuide.visibility !== "string") {
                savedGuide.surface =
                    oldMode === "hidden" ? "hidden" : oldMode === "standard" ? "standard" : "drawer-only";
            }
            if (
                (oldMode === "toggle" || oldMode === "minimal") &&
                typeof savedGuide.presentation !== "string" &&
                typeof savedGuide.visibility !== "string"
            ) {
                savedGuide.presentation = "float";
            }
            if (typeof savedGuide.launcher !== "string") {
                savedGuide.launcher = oldMode === "hidden" ? "hidden" : "native";
            }
            saved.guide = savedGuide;
            delete masthead.menuSidebarMode;
        }
    }

    // * MIGRATION guide v1 → v2 (one-time, if any legacy key is present).
    //   - visibility (enum)          → surface + presentation
    //   - autoOpen                    → openOnStart
    //   - miniText                    → miniGuide.iconOnly (same semantics: true = text hidden)
    //   - styling.masthead.hideHamburger → guide.launcher (then removed from the masthead)
    //   ! Runs AFTER the menuSidebarMode block so its legacy writes are folded in here.
    {
        const legacyMasthead =
            isSettingsObject(saved.styling) && isSettingsObject(saved.styling.masthead)
                ? saved.styling.masthead
                : undefined;
        const hasLegacyHamburger = legacyMasthead !== undefined && typeof legacyMasthead.hideHamburger === "boolean";
        if (isSettingsObject(saved.guide) || hasLegacyHamburger) {
            const g = isSettingsObject(saved.guide) ? saved.guide : {};
            if (typeof g.visibility === "string") {
                const legacy = g.visibility;
                if (typeof g.surface !== "string") {
                    g.surface = legacy === "hide-forced" ? "hidden" : legacy === "default" ? "standard" : "drawer-only";
                }
                if (typeof g.presentation !== "string") {
                    g.presentation = legacy === "hide-override" || legacy === "float-in" ? "float" : "docked";
                }
                delete g.visibility;
                applied.push("guide.visibility→surface+presentation");
            }
            if (typeof g.autoOpen === "boolean") {
                if (typeof g.openOnStart !== "boolean") g.openOnStart = g.autoOpen;
                delete g.autoOpen;
                applied.push("guide.autoOpen→openOnStart");
            }
            if (typeof g.miniText === "boolean") {
                if (!isSettingsObject(g.miniGuide)) g.miniGuide = { iconOnly: g.miniText };
                delete g.miniText;
                applied.push("guide.miniText→miniGuide.iconOnly");
            }
            if (hasLegacyHamburger) {
                if (typeof g.launcher !== "string") {
                    g.launcher = legacyMasthead.hideHamburger ? "hidden" : "native";
                }
                delete legacyMasthead.hideHamburger;
                applied.push("styling.masthead.hideHamburger→guide.launcher");
            }
            if (Object.keys(g).length > 0) saved.guide = g;
        }
    }

    // * REPAIR: an ALL-hidden group map emptied the entire guide and made every group card
    //   inert. Every group-visibility view (card header switch + order-row Sichtbar/Verborgen
    //   pill) writes this map, so the total state is reset once.
    //   ! Only the total state is repaired (>=6 known groups, every value true) — a partial
    //     selection is legitimate user intent and is left untouched.
    if (isSettingsObject(saved.guide)) {
        const entries = (saved.guide as Record<string, unknown>).entries;
        if (isSettingsObject(entries) && isSettingsObject(entries.groups)) {
            const hiddenGroups = (entries.groups as Record<string, unknown>).hidden;
            if (isSettingsObject(hiddenGroups)) {
                const keys = Object.keys(hiddenGroups);
                if (keys.length >= 6 && keys.every((key) => hiddenGroups[key] === true)) {
                    (entries.groups as Record<string, unknown>).hidden = {};
                    applied.push("guide.entries.groups.hidden: all hidden→reset");
                }
            }
        }
    }

    // * MIGRATION searchButton enum ("default"|"hide") → hideSearchButton boolean (one-time, if
    //   styling.masthead.searchButton is still saved as a string). "hide" → true, otherwise false.
    if (saved.styling && typeof saved.styling === "object") {
        const styling = saved.styling as Record<string, unknown>;
        const masthead = styling.masthead as Record<string, unknown> | undefined;
        if (masthead && typeof masthead.searchButton === "string") {
            applied.push("masthead.searchButton→hideSearchButton");
            masthead.hideSearchButton = masthead.searchButton === "hide";
            delete masthead.searchButton;
        }
    }

    // * MIGRATION styling.menuButton.margin → removed (one-time, if still saved).
    //   The field overrode the native container margin and made the button jump into the corner;
    //   the position is no longer overridden — delete only, no mapping needed.
    if (saved.styling && typeof saved.styling === "object") {
        const styling = saved.styling as Record<string, unknown>;
        const menuButton = styling.menuButton as Record<string, unknown> | undefined;
        if (menuButton && "margin" in menuButton) {
            applied.push("menuButton.margin removed");
            delete menuButton.margin;
        }
    }

    // * MIGRATION styling.menuButton.hide → visibility enum (one-time, if still saved).
    //   true → "hidden", false → "visible"; an already saved visibility wins. Runs on load,
    //   import and remote adopt so every path normalizes the old boolean shape.
    if (saved.styling && typeof saved.styling === "object") {
        const styling = saved.styling as Record<string, unknown>;
        const menuButton = styling.menuButton;
        if (menuButton && typeof menuButton === "object") {
            const menu = menuButton as Record<string, unknown>;
            if (typeof menu.hide === "boolean") {
                if (menu.visibility === undefined) {
                    menu.visibility = menu.hide ? "hidden" : "visible";
                }
                delete menu.hide;
                applied.push("menuButton.hide→visibility");
            }
        }
    }

    // * ! The legacy free-text rem typography migration lives in `migrateLegacySettings()`
    //   (design-contracts.md) so imports/remote adopts get the same numeric rem conversion.

    // * MIGRATION textShorten.viewsText (free text) → viewsWordMode enum (one-time, if the
    //   old key is still saved). "" → "none" (number only), any non-empty text → "locale"
    //   (number + locale word). The free text itself is discarded — the locale word comes from
    //   LOCALE_PATTERNS (de "Aufrufe", en "views"), no longer from the settings.
    if (saved.textShorten && typeof saved.textShorten === "object") {
        const textShorten = saved.textShorten as Record<string, unknown>;
        if ("viewsText" in textShorten) {
            applied.push("textShorten.viewsText→viewsWordMode");
            textShorten.viewsWordMode =
                typeof textShorten.viewsText === "string" && textShorten.viewsText !== "" ? "locale" : "none";
            delete textShorten.viewsText;
        }
    }

    // * MIGRATION guide.width {mini,full} → guide.width GuideWidthPreset (one-time, if
    //   guide.width is still saved as an object {mini:number, full:number}).
    //   Mapping of the old numeric values (the full guide is authoritative):
    //     full === 0           → "default"  (no override, YT default 240px)
    //     full > 0 && < 220    → "compact"  (narrower than default → 200px)
    //     full >= 220          → "large"    (>= default, e.g. 240 without override or wider → 280px)
    if (saved.guide && typeof saved.guide === "object") {
        const guide = saved.guide as Record<string, unknown>;
        const w = guide.width;
        if (w && typeof w === "object" && !Array.isArray(w)) {
            applied.push("guide.width→preset");
            const wo = w as Record<string, unknown>;
            const full = typeof wo.full === "number" ? (wo.full as number) : 0;
            let preset: GuideWidthPreset;
            if (full <= 0) preset = "default";
            else if (full < 220) preset = "compact";
            else preset = "large";
            guide.width = preset;
        }
    }

    // * MIGRATION startpage.columnsPreset adjective enum ("small"/"large"/"xlarge") → numeric
    //   string enum ("2"/"4"/"5"), one-time if an old adjective value is still saved.
    //   "default"/"custom" and customColumns stay unchanged. Without the migration an old
    //   value would fall back to "Standard" in the Select (no match), while the feature
    //   still reacts to the old key → display ≠ effect.
    //   fixHeightByColumns (removed feature field) is NOT mapped — mergeWithDefaults
    //   silently discards unknown keys.
    if (saved.startpage && typeof saved.startpage === "object") {
        const startpage = saved.startpage as Record<string, unknown>;
        const map: Record<string, string> = { small: "2", large: "4", xlarge: "5" };
        if (typeof startpage.columnsPreset === "string" && startpage.columnsPreset in map) {
            applied.push("startpage columns adjective→numeric");
            startpage.columnsPreset = map[startpage.columnsPreset];
        }
    }

    // * MIGRATION styling.titleMaxLines number → string (one-time, if saved as a number).
    //   titleMaxLines is a STRING enum ("1".."4", "99") — a saved number breaks the
    //   strict-equality check in grid-styling.ts and matches no Select option
    //   (display ≠ effect). Hand-edited settings imports stored 3 instead of "3".
    if (saved.styling && typeof saved.styling === "object") {
        const styling = saved.styling as Record<string, unknown>;
        if (typeof styling.titleMaxLines === "number") {
            applied.push("styling.titleMaxLines number→string");
            styling.titleMaxLines = String(styling.titleMaxLines);
        }
    }

    return applied;
}

/**
 * Loads settings from GM storage, deep-merged over defaults, plus the read outcome.
 *
 * * `ok=false` when the storage read THREW, the stored JSON is invalid, or the payload is not a
 *   plain object. The in-memory object still falls back to defaults, but callers must not treat
 *   those defaults as a trusted baseline — autosave refuses to overwrite storage with them.
 * Never throws.
 *
 * @returns The read outcome and a fully-formed Settings object.
 */
export function loadSettingsResult(): SettingsReadResult {
    const applied: string[] = [];
    let savedStr: unknown;
    try {
        savedStr = GM_getValue(SETTINGS_KEY, "{}");
    } catch (e) {
        // * A transient manager failure must NOT be mistaken for "no saved settings" — the
        //   served defaults would overwrite good storage on the next autosave.
        log.error(SCOPES.SETTINGS, "settings read failed — serving defaults without a trusted baseline", {
            key: SETTINGS_KEY,
            error: toErrorInfo(e),
        });
        return {
            ok: false,
            settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Settings,
            error: `read failed: ${toErrorInfo(e).message}`,
        };
    }
    let ok = true;
    let readError: string | undefined;
    let saved: Record<string, unknown>;
    try {
        const parsed = typeof savedStr === "string" ? JSON.parse(savedStr) : savedStr;
        if (!isSettingsObject(parsed)) {
            log.warn(SCOPES.SETTINGS, "stored settings have an unexpected shape — using defaults", {
                kind: Array.isArray(parsed) ? "array" : typeof parsed,
            });
            ok = false;
            readError = "stored settings have an unexpected shape";
            saved = {};
        } else {
            saved = parsed;
        }
    } catch (e) {
        log.error(SCOPES.SETTINGS, "stored settings JSON is invalid — using defaults (stored value kept)", {
            key: SETTINGS_KEY,
            rawLength: typeof savedStr === "string" ? savedStr.length : -1,
            error: toErrorInfo(e),
        });
        ok = false;
        readError = `invalid stored JSON: ${toErrorInfo(e).message}`;
        saved = {};
    }
    const defaults: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));

    // * MIGRATION styling.masthead.enabled → five per-segment gates (design-contracts.md).
    applied.push(...migrateLegacySettings(saved));

    // * MIGRATION legacy payload layouts — shared with import/remote-adopt (migrateStoredPayload).
    applied.push(...migrateStoredPayload(saved));

    // * MIGRATION ytTweaksEnabled (separate GM key) → system.tweaksEnabled (settings object).
    //   One-time, if `saved.system.tweaksEnabled` is not yet set. The old variable lived in
    //   the separate GM key "ytTweaksEnabled" (string "true"/"false"), saved by the dev-only
    //   TM menu entry. The old GM key is NOT deleted (backward-compat for old
    //   installations, remains unused).
    if (saved && typeof saved === "object") {
        const sys = (saved as Record<string, unknown>).system;
        const sysObj = sys && typeof sys === "object" ? (sys as Record<string, unknown>) : undefined;
        const hasTweaksEnabled = sysObj && typeof sysObj.tweaksEnabled === "boolean";
        if (!hasTweaksEnabled) {
            applied.push("ytTweaksEnabled→system.tweaksEnabled");
            // * Default true, if the old GM key was never set (GM_getValue returns "true").
            //   Guarded: a manager failure on this LEGACY key must not abort the whole load.
            let legacy = "true";
            try {
                legacy = GM_getValue("ytTweaksEnabled", "true");
            } catch (e) {
                log.warn(SCOPES.SETTINGS, "legacy kill-switch read failed — assuming enabled", {
                    error: toErrorInfo(e),
                });
            }
            const tweaksEnabled = legacy !== "false";
            if (!sysObj) {
                (saved as Record<string, unknown>).system = { tweaksEnabled };
            } else {
                sysObj.tweaksEnabled = tweaksEnabled;
            }
        }
    }

    if (applied.length > 0) {
        log.info(SCOPES.SETTINGS, "migrations applied", { migrations: applied });
    }

    // * mergeWithDefaults applies the dynamic boolean maps itself (root call).
    const merged = mergeWithDefaults(defaults, saved);
    merged.gui.autosaveDelayMs = sanitizeAutosaveDelay(merged.gui.autosaveDelayMs);
    sanitizeUnitFields(merged);
    return { ok, settings: merged, error: readError };
}

/**
 * Loads settings from GM storage, deep-merged over defaults.
 *
 * Never throws — unreadable storage falls back to defaults (see {@link loadSettingsResult} for
 * the outcome flag).
 *
 * @returns A fully-formed Settings object.
 */
export function loadSettings(): Settings {
    return loadSettingsResult().settings;
}

/**
 * Persists the given settings to GM storage as JSON.
 *
 * Logs success at debug and failures at error (with a rethrow, so the store can decide how to
 * surface a quota/manager failure). Never swallows the exception.
 *
 * @param obj - The settings object to store.
 */
export function saveSettings(obj: Settings): void {
    const json = JSON.stringify(obj);
    try {
        GM_setValue(SETTINGS_KEY, json);
        log.debug(SCOPES.SETTINGS, "settings persisted", { key: SETTINGS_KEY, chars: json.length });
    } catch (e) {
        log.error(SCOPES.SETTINGS, "persist failed — changes are in memory only", {
            key: SETTINGS_KEY,
            chars: json.length,
            error: toErrorInfo(e),
        });
        throw e;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Panel UI state (view + scroll position + panel geometry)
// ─────────────────────────────────────────────────────────────────────────────
// * Persists the active view/category, the content scroll position, and the floating
//   panel geometry (position + size). Geometry lives here (not in settings) so drag/resize
//   never touches autosave, dirty tracking, or cross-tab settings sync.
//   Survives panel close and page reload.

/** Persisted panel UI state: view + active category + content scroll position + geometry. */
export interface PanelUiState {
    /** View mode; missing in old saves → treated as "category". */
    view?: "start" | "category";
    /** Active category id (e.g. "video-item"). */
    activeCategory: string;
    /** Content scroll-top in pixels. */
    scrollTop: number;
    /** Floating panel left in px (missing → centered). */
    left?: number;
    /** Floating panel top in px (missing → centered). */
    top?: number;
    /** Panel width in px (missing → default). */
    width?: number;
    /** Panel height in px (missing → default). */
    height?: number;
}

/**
 * Reads the persisted panel UI state (view, active category, scroll position, geometry).
 *
 * @returns The state, or null if absent/malformed (geometry is sanitized per field).
 */
export function getPanelUi(): PanelUiState | null {
    try {
        const raw = GM_getValue(PANEL_UI_KEY, null);
        if (!raw) return null;
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (!parsed || typeof parsed.activeCategory !== "string" || typeof parsed.scrollTop !== "number") {
            return null;
        }
        const finite = (value: unknown): number | undefined =>
            typeof value === "number" && Number.isFinite(value) ? value : undefined;
        const view = parsed.view === "start" || parsed.view === "category" ? parsed.view : undefined;
        return {
            view,
            activeCategory: parsed.activeCategory,
            scrollTop: parsed.scrollTop,
            left: finite(parsed.left),
            top: finite(parsed.top),
            width: finite(parsed.width),
            height: finite(parsed.height),
        };
    } catch {
        // * Never throw: a failed/corrupt read must not block panel mount.
        return null;
    }
}

/**
 * Persists the panel UI state (view, active category, scroll position, geometry).
 *
 * ! Never throws: a quota/manager failure must not break navigation or panel close.
 *
 * @param state - The UI state to store.
 */
export function savePanelUi(state: PanelUiState): void {
    try {
        GM_setValue(PANEL_UI_KEY, JSON.stringify(state));
    } catch (e) {
        log.warn(SCOPES.SETTINGS, "panel UI write failed — kept in memory only", {
            error: toErrorInfo(e),
        });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Palette history (recent + most-used sections)
// ─────────────────────────────────────────────────────────────────────────────
// * Visit history for the command palette's empty state. Lives in its own GM key
//   (not in settings): visit counters are UI telemetry, so they never touch autosave,
//   dirty tracking or cross-tab settings sync. Read paths sanitize hard — unknown
//   section ids are dropped at render time by the palette itself.

/** Max entries kept in the persisted palette history. */
export const PALETTE_HISTORY_MAX = 20;
/** Upper bound for a single section's visit counter. */
const PALETTE_HISTORY_COUNT_MAX = 999;

/** One palette history record: a visited section plus its visit counters. */
export interface PaletteHistoryEntry {
    /** Category id (e.g. "video-item"). */
    catId: string;
    /** Section id within the category. */
    secId: string;
    /** Epoch milliseconds of the last visit. */
    lastVisit: number;
    /** Total number of visits. */
    count: number;
}

/** Dedupe key for a history record. */
function paletteHistoryKey(entry: { catId: string; secId: string }): string {
    return `${entry.catId}|${entry.secId}`;
}

/**
 * Reads the persisted palette history.
 *
 * @returns Sanitized entries, newest first (max {@link PALETTE_HISTORY_MAX}); empty on any
 *          read/parse/shape failure.
 */
export function getPaletteHistory(): PaletteHistoryEntry[] {
    const raw = GM_getValue(PALETTE_HISTORY_KEY, null);
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const byKey = new Map<string, PaletteHistoryEntry>();
        for (const item of parsed) {
            if (!item || typeof item !== "object") continue;
            const { catId, secId, lastVisit, count } = item as Record<string, unknown>;
            if (typeof catId !== "string" || catId.length === 0) continue;
            if (typeof secId !== "string" || secId.length === 0) continue;
            if (typeof lastVisit !== "number" || !Number.isFinite(lastVisit)) continue;
            if (typeof count !== "number" || !Number.isFinite(count) || count < 1) continue;
            const entry: PaletteHistoryEntry = {
                catId,
                secId,
                lastVisit,
                count: Math.min(Math.floor(count), PALETTE_HISTORY_COUNT_MAX),
            };
            const existing = byKey.get(paletteHistoryKey(entry));
            byKey.set(paletteHistoryKey(entry), {
                catId,
                secId,
                lastVisit: Math.max(entry.lastVisit, existing?.lastVisit ?? entry.lastVisit),
                count: Math.max(entry.count, existing?.count ?? 0),
            });
        }
        return [...byKey.values()].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, PALETTE_HISTORY_MAX);
    } catch {
        return [];
    }
}

/**
 * Persists the palette history (newest first, capped at {@link PALETTE_HISTORY_MAX}).
 *
 * ! Never throws: a failed history write must not block navigation or the panel.
 *
 * @param entries - The history entries to store.
 */
export function savePaletteHistory(entries: PaletteHistoryEntry[]): void {
    const trimmed = [...entries].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, PALETTE_HISTORY_MAX);
    try {
        GM_setValue(PALETTE_HISTORY_KEY, JSON.stringify(trimmed));
    } catch (e) {
        log.warn(SCOPES.SETTINGS, "palette history write failed — kept in memory only", {
            error: toErrorInfo(e),
        });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Settings field catalog — single source of truth for the new shell
// ─────────────────────────────────────────────────────────────────────────────
// * Mirrors every control of the existing tabs, including bespoke categories
//   (menubar/guide/system) whose UI is still rendered by dedicated components.
//   The palette, dependency hints and import validation read from this catalog;
//   persistence UX lives in the stores. Keep it in sync with src/lib/core/settings.ts
//   (parity test).

import type { Catalog, CatalogSection, FieldDef, FieldOption } from "./field.types";
import { REM_PX_ALTERNATIVE } from "./stepper-units";
import { SHOW_OPTIONS, STATE_OPTIONS, VISIBILITY_OPTIONS } from "./boolean-options";
import { CURVE_ICONS } from "../icons";
import { GUIDE_GROUPS } from "../../core/features/guide-groups";
import { MAX_BASE_WIDTH, MIN_BASE_WIDTH } from "../../core/features/startpage-grid";
import {
    CHIP_SIZE_CUSTOM_MAX,
    CHIP_SIZE_CUSTOM_MIN,
    CHIP_SIZE_CUSTOM_STEP,
    DIM_WATCHED_PROGRESS_STEP_VALUES,
    HISTORY_COLUMNS_MAX,
    HISTORY_COLUMNS_MIN,
    META_SIZE_MAX,
    META_SIZE_MIN,
    META_SIZE_STEP,
    META_SPACING_MAX,
    META_SPACING_MIN,
    META_SPACING_STEP,
    PREVIEW_DELAY_CUSTOM_MAX,
    PREVIEW_DELAY_CUSTOM_MIN,
    PREVIEW_DELAY_CUSTOM_STEP,
    PREVIEW_DELAY_PRESET_MS,
    SCROLL_TOAST_EDGE_OFFSET_MAX,
    SCROLL_TOAST_EDGE_OFFSET_MIN,
    SCROLL_TOAST_EDGE_OFFSET_STEP,
    SCROLL_TOAST_SIZE_CUSTOM_MAX,
    SCROLL_TOAST_SIZE_CUSTOM_MIN,
    SCROLL_TOAST_SIZE_CUSTOM_STEP,
    SCROLL_TOAST_SIZE_UNITS,
    SCROLL_TOAST_TIMEOUT_MS,
    SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
    SCROLL_TOAST_TOLERANCE_CUSTOM_MIN,
    SCROLL_TOAST_TOLERANCE_CUSTOM_STEP,
    TITLE_SIZE_MAX,
    TITLE_SIZE_MIN,
    TITLE_SIZE_STEP,
    UNIT_GAP_PX_MAX,
    UNIT_GAP_PX_MIN,
    UNIT_GAP_VALUES,
    VIEWS_DECIMALS_OFF,
    WATCH_ACTIONS_GAP_MAX,
    WATCH_ACTIONS_GAP_MIN,
    WATCH_ACTIONS_GAP_STEP,
    WATCH_SECONDARY_EXTRA_WIDTH_MIN,
    WATCH_SECONDARY_EXTRA_WIDTH_STEP,
    WATCH_SECONDARY_ITEM_MAX,
    WATCH_SECONDARY_ITEM_MIN,
    WATCH_SECONDARY_UNITS,
    WATCH_SECONDARY_WIDTH_MIN,
    WATCH_SECONDARY_WIDTH_STEP,
} from "../../core/settings";

const o = (value: string, labelKey?: string, descKey?: string, extra: Partial<FieldOption> = {}): FieldOption => ({
    value,
    labelKey,
    descKey,
    ...extra,
});

/** Ads group gate: all visible, all hidden, or per-item (virtual overwrite of the item flags). */
export const ADS_MODE_OPTIONS: FieldOption[] = [
    o("show", "opt.adsMode.show", "optdesc.adsMode.show"),
    o("hide", "opt.adsMode.hide", "optdesc.adsMode.hide"),
    o("granular", "opt.adsMode.granular", "optdesc.adsMode.granular"),
];

const LINES: FieldOption[] = [
    o("1", "opt.lines1"),
    o("2", "opt.lines2"),
    o("3", "opt.lines3"),
    o("4", "opt.lines4"),
    o("99", "opt.linesAll"),
];

const TITLE_ALIGN: FieldOption[] = [
    o("start", "opt.alignStart"),
    o("center", "opt.alignCenter"),
    o("end", "opt.alignEnd"),
    o("justify", "opt.alignJustify"),
];

const META_ALIGN: FieldOption[] = [
    o("left", "opt.alignStart"),
    o("center", "opt.alignCenter"),
    o("right", "opt.alignEnd"),
    o("block", "opt.alignBlock"),
];

const META_LAYOUT: FieldOption[] = [
    o("mixed", "opt.metaLayoutMixed", "optdesc.metaLayoutMixed", {
        labelSuffixKey: "optsuffix.metaLayoutMixed",
    }),
    o("split", "opt.metaLayoutSplit", "optdesc.metaLayoutSplit", {
        labelSuffixKey: "optsuffix.metaLayoutSplit",
    }),
];

/** Watch-history page layout: YouTube-native row list vs. card grid. */
const HISTORY_LAYOUT: FieldOption[] = [
    o("list", "opt.historyLayoutList", "optdesc.historyLayoutList"),
    o("grid", "opt.historyLayoutGrid", "optdesc.historyLayoutGrid"),
];

/** Fixed day-divider palette: native theme-adaptive gray vs. YouTube brand red. */
const DAY_DIVIDER_COLOR_OPTIONS: FieldOption[] = [
    { value: "gray", labelKey: "opt.youtubeGray" },
    { value: "red", labelKey: "opt.youtubeRed" },
];

const statsGap = (): FieldOption[] => [
    o("tight", "opt.spacingTight", undefined, { labelSuffix: "(8px)" }),
    o("normal", "opt.spacingNormal", undefined, { labelSuffix: "(16px)" }),
    o("relaxed", "opt.spacingRelaxed", undefined, { labelSuffix: "(24px)" }),
];

const GAP_OPTIONS: FieldOption[] = UNIT_GAP_VALUES.map((gap) => {
    if (gap === "none") return o(gap, "opt.gapNone");
    if (gap === "whitespace") return o(gap, "opt.gapWhitespace");
    return o(gap, "opt.gapCustom");
});

const VIEWS_ICON_OPTIONS: FieldOption[] = [
    o("standard", "opt.viewsIconStandard", "optdesc.viewsIconStandard"),
    o("auge", "opt.viewsIconAuge", "optdesc.viewsIconAuge"),
    o("hidden", "opt.viewsIconHidden", "optdesc.viewsIconHidden"),
];

const avatarSizes: FieldOption[] = [
    o("xsmall", "opt.xsmall", undefined, { labelSuffix: "(20px)" }),
    o("small", "opt.small", undefined, { labelSuffix: "(28px)" }),
    o("medium", "opt.medium", undefined, { labelSuffix: "(36px)" }),
    o("large", "opt.large", undefined, { labelSuffix: "(48px)" }),
    o("xlarge", "opt.xlarge", undefined, { labelSuffix: "(64px)" }),
];

const menuSizes: FieldOption[] = [
    o("default", "opt.menuSizeDefault", undefined, { labelSuffix: "(36px)" }),
    o("xsmall", "opt.xsmall", undefined, { labelSuffix: "(16px)" }),
    o("small", "opt.small", undefined, { labelSuffix: "(20px)" }),
    o("medium", "opt.medium", undefined, { labelSuffix: "(24px)" }),
    o("large", "opt.large", undefined, { labelSuffix: "(32px)" }),
    o("xlarge", "opt.xlarge", undefined, { labelSuffix: "(40px)" }),
];

const MENU_VISIBILITY_OPTIONS: FieldOption[] = [
    o("visible", "opt.visible"),
    o("hidden", "opt.hidden"),
    o("hover", "opt.menuVisibilityHover"),
];

const MENU_ARRANGEMENT_OPTIONS: FieldOption[] = [
    o("vertical", "opt.menuArrangementVertical"),
    o("horizontal", "opt.menuArrangementHorizontal"),
];

const MENU_POSITION_OPTIONS: FieldOption[] = [o("top", "opt.menuPositionTop"), o("bottom", "opt.menuPositionBottom")];

const PREVIEW_DELAY_OPTIONS: FieldOption[] = [
    o("off", "opt.delayOff", "optdesc.delayOff", { labelSuffixMs: PREVIEW_DELAY_PRESET_MS.off }),
    o("short", "opt.delayShort", "optdesc.delayShort", { labelSuffixMs: PREVIEW_DELAY_PRESET_MS.short }),
    o("normal", "opt.delayNormal", "optdesc.delayNormal", { labelSuffixMs: PREVIEW_DELAY_PRESET_MS.normal }),
    o("long", "opt.delayLong", "optdesc.delayLong", { labelSuffixMs: PREVIEW_DELAY_PRESET_MS.long }),
    o("custom", "opt.delayCustom", "optdesc.delayCustom", { labelSuffixPath: "previewDelay.customMs" }),
];

const COLOR_OPTIONS: FieldOption[] = [
    o("default", "opt.chipColorDefault", "optdesc.chipColorDefault"),
    o("red", "opt.chipColorRed", "optdesc.chipColorRed"),
    o("blue", "opt.chipColorBlue", "optdesc.chipColorBlue"),
    o("green", "opt.chipColorGreen", "optdesc.chipColorGreen"),
    o("purple", "opt.chipColorPurple", "optdesc.chipColorPurple"),
    o("orange", "opt.chipColorOrange", "optdesc.chipColorOrange"),
    o("white", "opt.chipColorWhite", "optdesc.chipColorWhite"),
    o("gray", "opt.chipColorGray", "optdesc.chipColorGray"),
    o("dark", "opt.chipColorDark", "optdesc.chipColorDark"),
    o("custom", "opt.chipColorCustom", "optdesc.chipColorCustom"),
];

const INACTIVE_COLOR_OPTIONS: FieldOption[] = COLOR_OPTIONS.map((option) =>
    option.value === "red" ? { ...option, descKey: "optdesc.chipInactiveColorRed" } : option,
);

const CHIP_LAYOUT: FieldOption[] = [
    o("collapse", "opt.chipLayoutCollapse", "optdesc.chipLayoutCollapse"),
    o("stack", "opt.chipLayoutStack", "optdesc.chipLayoutStack"),
    o("hide", "opt.chipLayoutHide", "optdesc.chipLayoutHide"),
];

const CHIP_SIZES: FieldOption[] = [
    o("small", "opt.chipSizeSmall", "optdesc.chipSizeSmall"),
    o("standard", "opt.chipSizeStandard", "optdesc.chipSizeStandard"),
    o("large", "opt.chipSizeLarge", "optdesc.chipSizeLarge"),
    o("custom", "opt.chipSizeCustom", "optdesc.chipSizeCustom"),
];

/** Scope mode of the Filter-Chips category: per-surface cards or one shared card. */
const CHIP_SETTINGS_MODES: FieldOption[] = [
    o("separate", "opt.chipModeSeparate", "optdesc.chipModeSeparate"),
    o("uniform", "opt.chipModeUniform", "optdesc.chipModeUniform"),
];

const CHIP_ALIGN: FieldOption[] = [
    o("left", "opt.chipAlignLeft"),
    o("center", "opt.chipAlignCenter"),
    o("right", "opt.chipAlignRight"),
];

/** Scroll behaviour of the home chip bar (sticky below the masthead or scrolls with the page). */
const CHIP_HOME_SCROLL: FieldOption[] = [
    o("sticky", "opt.chipsHomeScrollSticky", "optdesc.chipsHomeScrollSticky"),
    o("scroll", "opt.chipsHomeScrollScroll", "optdesc.chipsHomeScrollScroll"),
];

const ACTION_BUTTONS: FieldOption[] = [
    o("standard", "opt.actionStandard", "optdesc.actionStandard"),
    o("verstecken", "opt.actionHide", "optdesc.actionHide"),
];

/** Action-bar alignment: stored `left` | `right`; `right` is YouTube-native. */
const ACTION_ALIGN: FieldOption[] = [o("left", "opt.alignStart"), o("right", "opt.alignEnd")];

const DESC_LINES: FieldOption[] = [
    o("2", "opt.descLines2", "optdesc.descLines2"),
    o("3", "opt.descLines3", "optdesc.descLines3"),
    o("4", "opt.descLines4", "optdesc.descLines4"),
    o("5", "opt.descLines5", "optdesc.descLines5"),
];

const NOTIFICATIONS: FieldOption[] = [
    o("default", "opt.notifDefault", "optdesc.notifDefault"),
    o("always", "opt.notifAlways", "optdesc.notifAlways"),
    o("empty", "opt.notifEmpty", "optdesc.notifEmpty"),
];

const LOGO_MODES: FieldOption[] = [
    o("default", "opt.logoDefault"),
    o("no-country", "opt.logoNoCountry"),
    o("logo-only", "opt.logoOnly"),
    o("logo-only-muted", "opt.logoOnlyMuted"),
    o("custom-home", "opt.logoHome"),
    o("hide", "opt.logoHide"),
];

const POSITION: FieldOption[] = [o("left", "opt.btnLeft"), o("none", "opt.btnNone"), o("right", "opt.btnRight")];

export const MASTHEAD_OPACITY_OPTIONS: FieldOption[] = [
    o("100", "opt.opacity100", "optdesc.opacity100", { labelSuffix: "(100%)" }),
    o("75", "opt.opacity75", "optdesc.opacity75", { labelSuffix: "(75%)" }),
    o("50", "opt.opacity50", "optdesc.opacity50", { labelSuffix: "(50%)" }),
    o("25", "opt.opacity25", "optdesc.opacity25", { labelSuffix: "(25%)" }),
    o("0", "opt.opacity0", "optdesc.opacity0", { labelSuffix: "(0%)" }),
];

export const MASTHEAD_ANIM_OPTIONS: FieldOption[] = [
    o("0", "opt.animInstant", "optdesc.animInstant", { labelSuffix: "(0ms)" }),
    o("100", "opt.anim100", "optdesc.anim100", { labelSuffix: "(100ms)" }),
    o("150", "opt.anim150", "optdesc.anim150", { labelSuffix: "(150ms)" }),
    o("200", "opt.anim200", "optdesc.anim200", { labelSuffix: "(200ms)" }),
    o("400", "opt.anim400", "optdesc.anim400", { labelSuffix: "(400ms)" }),
];

const GRID_COLUMNS: FieldOption[] = [
    o("default", "opt.gridDefault", "optdesc.gridDefault"),
    o("1", "opt.gridOneColumn", "optdesc.gridCols1"),
    o("2", "opt.gridTwoColumns", "optdesc.gridCols2"),
    ...Array.from({ length: 8 }, (_, i) => {
        const n = i + 3;
        return o(String(n), "opt.gridColumns", `optdesc.gridCols${n}`, { labelParams: { n } });
    }),
    o("custom", "opt.gridCustom", "optdesc.gridCustom"),
];

const GRID_MODES: FieldOption[] = [o("static", "opt.gridModeStatic"), o("dynamic", "opt.gridModeDynamic")];

/** Scroll-toast reveal trigger. */
const SCROLL_TOAST_BEHAVIOURS: FieldOption[] = [
    o("always", "opt.scrollToastAlways"),
    o("hover", "opt.scrollToastHover"),
    o("scroll", "opt.scrollToastScroll"),
    o("combined", "opt.scrollToastCombined"),
];

/** Right-corner hover-zone height (fractions of the viewport height). */
const SCROLL_TOAST_RANGES: FieldOption[] = [
    o("small", "opt.scrollToastRangeSmall", undefined, { labelSuffix: "(1/10 vh)" }),
    o("normal", "opt.scrollToastRangeNormal", undefined, { labelSuffix: "(1/8 vh)" }),
    o("wide", "opt.scrollToastRangeWide", undefined, { labelSuffix: "(1/6 vh)" }),
    o("large", "opt.scrollToastRangeLarge", undefined, { labelSuffix: "(1/4 vh)" }),
];

/** Auto-hide delay after a scroll-triggered reveal. */
const SCROLL_TOAST_TIMEOUTS: FieldOption[] = [
    o("never", "opt.scrollToastTimeoutNever", undefined, { labelSuffix: "(∞)" }),
    o("fast", "opt.scrollToastTimeoutFast", undefined, { labelSuffixMs: SCROLL_TOAST_TIMEOUT_MS.fast }),
    o("normal", "opt.scrollToastTimeoutNormal", undefined, { labelSuffixMs: SCROLL_TOAST_TIMEOUT_MS.normal }),
    o("slow", "opt.scrollToastTimeoutSlow", undefined, { labelSuffixMs: SCROLL_TOAST_TIMEOUT_MS.slow }),
];

/** Chip anatomy. */
const SCROLL_TOAST_STYLES: FieldOption[] = [
    o("icon+text", "opt.scrollToastStyleIconText"),
    o("text", "opt.scrollToastStyleText"),
    o("icon", "opt.scrollToastStyleIcon"),
];

/** Horizontal anchor of the chips and of their hover band. */
const SCROLL_TOAST_POSITION_OPTIONS: FieldOption[] = [
    o("left", "opt.scrollToastPositionLeft"),
    o("center", "opt.scrollToastPositionCenter"),
    o("right", "opt.scrollToastPositionRight"),
];

/** Chip height presets; `custom` unlocks the storage-unit height stepper. */
const SCROLL_TOAST_SIZE_OPTIONS: FieldOption[] = [
    o("small", "opt.scrollToastSizeSmall", undefined, { labelSuffix: "(26px)" }),
    o("medium", "opt.scrollToastSizeMedium", undefined, { labelSuffix: "(32px)" }),
    o("large", "opt.scrollToastSizeLarge", undefined, { labelSuffix: "(40px)" }),
    o("custom", "opt.scrollToastSizeCustom", undefined, { labelSuffix: "(1–96)" }),
];

/** Chip background treatment. */
const SCROLL_TOAST_SURFACE_OPTIONS: FieldOption[] = [
    o("off", "opt.scrollToastSurfaceOff"),
    o("minimal", "opt.scrollToastSurfaceMinimal"),
    o("normal", "opt.scrollToastSurfaceNormal"),
    o("strong", "opt.scrollToastSurfaceStrong"),
];

/** Outer elevation-shadow intensity. */
const SCROLL_TOAST_SHADOW_OPTIONS: FieldOption[] = [
    o("off", "opt.scrollToastShadowOff"),
    o("minimal", "opt.scrollToastShadowMinimal"),
    o("normal", "opt.scrollToastShadowNormal"),
    o("strong", "opt.scrollToastShadowStrong"),
];

/** Outer elevation-shadow extent. */
const SCROLL_TOAST_SHADOW_SIZE_OPTIONS: FieldOption[] = [
    o("minimal", "opt.scrollToastShadowSizeMinimal"),
    o("normal", "opt.scrollToastShadowSizeNormal"),
    o("strong", "opt.scrollToastShadowSizeStrong"),
];

/** Click tolerance presets; `custom` unlocks the plain px tolerance stepper. */
const SCROLL_TOAST_TOLERANCE_OPTIONS: FieldOption[] = [
    o("off", "opt.scrollToastToleranceOff", undefined, { labelSuffix: "(0px)" }),
    o("small", "opt.scrollToastToleranceSmall", undefined, { labelSuffix: "(8px)" }),
    o("medium", "opt.scrollToastToleranceMedium", undefined, { labelSuffix: "(16px)" }),
    o("large", "opt.scrollToastToleranceLarge", undefined, { labelSuffix: "(24px)" }),
    o("custom", "opt.scrollToastToleranceCustom", undefined, { labelSuffix: "(0–64)" }),
];

/** Secondary-column arrangement: pins one of YouTube's own watch layouts. */
const SECONDARY_LAYOUT_MODES: FieldOption[] = [
    o("dynamic", "opt.secondaryLayoutDynamic", "optdesc.secondaryLayoutDynamic"),
    o("vertical", "opt.secondaryLayoutVertical", "optdesc.secondaryLayoutVertical"),
    o("horizontal", "opt.secondaryLayoutHorizontal", "optdesc.secondaryLayoutHorizontal"),
    o("tabs", "opt.secondaryLayoutTabs", "optdesc.secondaryLayoutTabs"),
];

/** Extras placement for the tab view: above the host or inside a dedicated extras tab. */
const SECONDARY_EXTRAS_MODES: FieldOption[] = [
    o("above", "opt.secondaryExtrasAbove", "optdesc.secondaryExtrasAbove"),
    o("tab", "opt.secondaryExtrasTab", "optdesc.secondaryExtrasTab"),
];

const MASTHEAD_BUTTONS = [
    "history",
    "subscriptions",
    "playlists",
    "watchLater",
    "likedVideos",
    "myVideos",
    "downloads",
    "settings",
] as const;

const mastheadButtonFields: FieldDef[] = MASTHEAD_BUTTONS.map((key) => ({
    path: `styling.masthead.${key}Button`,
    labelKey: `field.${key}Button`,
    kind: "segmented",
    options: POSITION,
}));

const guideGroupSections: CatalogSection[] = GUIDE_GROUPS.map((group) => ({
    id: `guide-group-${group.id}`,
    // * Real gate: the group is hidden on YouTube when this flag is true, so the header
    //   switch is inverted (ON = group visible).
    toggleKey: `guide.entries.groups.hidden.${group.id}`,
    toggleInverted: true,
    disabledBy: { path: "guide.enabled", equals: false },
    extraPaths: ["guide.entries.order"],
    fields: group.entryKeys.map((key) => ({
        path: `guide.entries.hidden.${key}`,
        labelKey: `field.guideEntry.${key}`,
        kind: "segmented",
        bool: true,
        options: VISIBILITY_OPTIONS,
    })),
}));

/**
 * The complete field catalog.
 *
 * * Categories marked by the shell as custom (menubar, guide-sidebar, system) still
 *   carry full metadata so palette search and import validation work; their UI is
 *   rendered by the existing dedicated components.
 */
export const CATALOG: Catalog = {
    "video-item": [
        {
            id: "thumbnail",
            toggleKey: "zones.thumbnail",
            fields: [
                {
                    path: "dimWatched.brightness",
                    labelKey: "field.dimWatched",
                    kind: "select",
                    groupKey: "subsec.seenVideos",
                    options: [
                        o("off", "opt.brightOff", "optdesc.brightOff"),
                        o("subtle", "opt.brightSubtle", "optdesc.brightSubtle"),
                        o("light", "opt.brightLight", "optdesc.brightLight"),
                        o("medium", "opt.brightMedium", "optdesc.brightMedium"),
                        o("strong", "opt.brightStrong", "optdesc.brightStrong"),
                    ],
                },
                {
                    path: "dimWatched.progressSteps",
                    labelKey: "field.progressSteps",
                    kind: "select",
                    num: true,
                    groupKey: "subsec.seenVideos",
                    options: DIM_WATCHED_PROGRESS_STEP_VALUES.map((n) => o(String(n), `opt.dimSteps${n}`)),
                    disabledBy: { path: "dimWatched.brightness", equals: "off" },
                },
                {
                    path: "dimWatched.stepIntensity",
                    labelKey: "field.stepIntensity",
                    kind: "select",
                    groupKey: "subsec.seenVideos",
                    options: [
                        o("subtle", "opt.stepIntSubtle", undefined, { icon: CURVE_ICONS.linear }),
                        o("medium", "opt.stepIntMedium", undefined, { icon: CURVE_ICONS.root }),
                        o("strong", "opt.stepIntStrong", undefined, { icon: CURVE_ICONS.cbrt }),
                    ],
                    disabledBy: {
                        anyOf: [
                            { path: "dimWatched.brightness", equals: "off" },
                            { path: "dimWatched.progressSteps", equals: 1 },
                        ],
                    },
                },
                {
                    path: "previewDelay.preset",
                    labelKey: "field.previewDelay",
                    kind: "select",
                    options: PREVIEW_DELAY_OPTIONS,
                    groupKey: "subsec.preview",
                },
                {
                    path: "previewDelay.customMs",
                    labelKey: "field.previewDelayCustom",
                    kind: "stepper",
                    min: PREVIEW_DELAY_CUSTOM_MIN,
                    max: PREVIEW_DELAY_CUSTOM_MAX,
                    step: PREVIEW_DELAY_CUSTOM_STEP,
                    unit: "ms",
                    groupKey: "subsec.preview",
                    visibleWhen: { path: "previewDelay.preset", equals: "custom" },
                },
            ],
        },
        {
            id: "badges",
            toggleKey: "zones.badges",
            fields: [
                {
                    path: "autoSyncBadge.mode",
                    labelKey: "field.autoSyncMode",
                    kind: "select",
                    groupKey: "subsec.autoSync",
                    options: [
                        o("standard", "opt.badgeStandard", "optdesc.badgeStandard"),
                        o("hidden", "opt.badgeHidden", "optdesc.badgeHidden"),
                        o("integrated", "opt.badgeIntegrated", "optdesc.badgeIntegrated"),
                    ],
                },
                {
                    path: "hypeBadge.mode",
                    labelKey: "field.hypeMode",
                    kind: "select",
                    groupKey: "subsec.hype",
                    options: [
                        o("standard", "opt.badgeStandard", "optdesc.badgeStandard"),
                        o("hidden", "opt.badgeHidden", "optdesc.hypeBadgeHidden"),
                        o("integrated", "opt.badgeIntegrated", "optdesc.badgeIntegrated"),
                    ],
                },
            ],
        },
        {
            id: "typography",
            toggleKey: "styling.enabled",
            fields: [
                {
                    path: "styling.titleSize",
                    labelKey: "field.titleSize",
                    kind: "stepper",
                    min: TITLE_SIZE_MIN,
                    max: TITLE_SIZE_MAX,
                    step: TITLE_SIZE_STEP,
                    unit: "rem",
                    unitPath: "styling.titleSizeUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                    groupKey: "subsec.title",
                },
                {
                    path: "styling.titleMaxLines",
                    labelKey: "field.titleMaxLines",
                    kind: "select",
                    options: LINES,
                    groupKey: "subsec.title",
                },
                {
                    path: "styling.titleAlign",
                    labelKey: "field.titleAlign",
                    kind: "select",
                    options: TITLE_ALIGN,
                    groupKey: "subsec.title",
                },
                {
                    path: "styling.metaSize",
                    labelKey: "field.metaSize",
                    kind: "stepper",
                    min: META_SIZE_MIN,
                    max: META_SIZE_MAX,
                    step: META_SIZE_STEP,
                    unit: "rem",
                    unitPath: "styling.metaSizeUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                    groupKey: "subsec.meta",
                },
                {
                    path: "styling.metaSpacing",
                    labelKey: "field.metaSpacing",
                    kind: "stepper",
                    min: META_SPACING_MIN,
                    max: META_SPACING_MAX,
                    step: META_SPACING_STEP,
                    unit: "rem",
                    unitPath: "styling.metaSpacingUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                    groupKey: "subsec.meta",
                },
                {
                    path: "styling.metaAlign",
                    labelKey: "field.metaAlign",
                    kind: "select",
                    options: META_ALIGN,
                    groupKey: "subsec.meta",
                },
                {
                    path: "styling.metaLayout",
                    labelKey: "field.metaLayout",
                    kind: "select",
                    options: META_LAYOUT,
                    groupKey: "subsec.meta",
                },
                {
                    path: "styling.metaStatsGap",
                    labelKey: "field.metaStatsGap",
                    kind: "select",
                    options: statsGap(),
                    groupKey: "subsec.meta",
                },
                {
                    path: "styling.forceEqualHeight",
                    labelKey: "field.forceEqualHeight",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.layout",
                },
            ],
        },
        {
            id: "meta-row",
            toggleKey: "zones.metaRow",
            fields: [
                {
                    path: "styling.avatar.enabled",
                    labelKey: "field.avatarEnabled",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.channel",
                },
                {
                    path: "styling.avatar.hide",
                    labelKey: "field.avatarHide",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    groupKey: "subsec.channel",
                },
                {
                    path: "styling.avatar.size",
                    labelKey: "field.avatarSize",
                    kind: "select",
                    options: avatarSizes,
                    groupKey: "subsec.channel",
                },
                {
                    path: "styling.avatar.margin",
                    labelKey: "field.marginRight",
                    kind: "stepper",
                    min: 0,
                    max: 5,
                    step: 0.1,
                    unit: "rem",
                    unitPath: "styling.avatar.marginUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                    groupKey: "subsec.channel",
                },
                {
                    path: "hideElements.enabled",
                    labelKey: "field.verifiedEnabled",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.channel",
                },
                {
                    path: "hideElements.hideVerifiedBadge",
                    labelKey: "field.hideVerifiedBadge",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    groupKey: "subsec.channel",
                },
                {
                    path: "metaChannelLink.enabled",
                    labelKey: "field.channelLinkEnabled",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.channel",
                },
                {
                    path: "styling.menuButton.enabled",
                    labelKey: "field.menuButtonEnabled",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.menu",
                },
                {
                    path: "styling.menuButton.visibility",
                    labelKey: "field.menuVisibility",
                    kind: "select",
                    options: MENU_VISIBILITY_OPTIONS,
                    groupKey: "subsec.menu",
                    keywords: ["menu", "punkte", "sichtbar", "ausgeblendet", "hover"],
                },
                {
                    path: "styling.menuButton.size",
                    labelKey: "field.menuHitArea",
                    kind: "select",
                    options: menuSizes,
                    groupKey: "subsec.menu",
                    keywords: ["menu", "punkte", "größe", "size", "standard", "android"],
                },
                {
                    path: "styling.menuButton.arrangement",
                    labelKey: "field.menuArrangement",
                    kind: "select",
                    options: MENU_ARRANGEMENT_OPTIONS,
                    groupKey: "subsec.menu",
                    keywords: ["menu", "punkte", "anordnung", "vertikal", "horizontal", "android"],
                },
                {
                    path: "styling.menuButton.position",
                    labelKey: "field.menuPosition",
                    kind: "select",
                    options: MENU_POSITION_OPTIONS,
                    groupKey: "subsec.menu",
                    keywords: ["menu", "punkte", "position", "oben", "unten", "rechts"],
                },
                {
                    path: "styling.menuButton.reserveSpace",
                    labelKey: "field.menuReserveSpace",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.menu",
                    keywords: ["menu", "punkte", "platz", "reserve", "layout", "text"],
                },
            ],
        },
        {
            id: "views-date",
            toggleKey: "zones.stats",
            fields: [
                {
                    path: "textShorten.viewsWordMode",
                    labelKey: "field.viewsWordMode",
                    kind: "select",
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                    options: [
                        o("none", "opt.viewsWordNone", "optdesc.viewsWordNone"),
                        o("locale", "opt.viewsWordLocale", "optdesc.viewsWordLocale"),
                    ],
                },
                {
                    path: "textShorten.viewsGap",
                    labelKey: "field.viewsGapLabel",
                    kind: "segmented",
                    options: GAP_OPTIONS,
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.viewsGapPx",
                    labelKey: "field.viewsGapPx",
                    kind: "stepper",
                    min: UNIT_GAP_PX_MIN,
                    max: UNIT_GAP_PX_MAX,
                    step: 1,
                    unit: "px",
                    visibleWhen: { path: "textShorten.viewsGap", equals: "custom" },
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.icons.viewsIcon",
                    labelKey: "field.viewsIcon",
                    kind: "segmented",
                    options: VIEWS_ICON_OPTIONS,
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.views.roundMode",
                    labelKey: "field.roundMode",
                    kind: "select",
                    options: [
                        o("round", "opt.round", "optdesc.round"),
                        o("truncate", "opt.truncate", "optdesc.truncate"),
                    ],
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.views.decimals",
                    labelKey: "field.decimals",
                    kind: "select",
                    num: true,
                    options: [
                        {
                            value: String(VIEWS_DECIMALS_OFF),
                            labelKey: "opt.decimalsOff",
                            labelSuffixKey: "optsuffix.decimalsOff",
                            descKey: "optdesc.decimalsOff",
                        },
                        { value: "0", label: "0", labelSuffixKey: "optsuffix.decimals0", descKey: "optdesc.decimals0" },
                        { value: "1", label: "1", labelSuffixKey: "optsuffix.decimals1", descKey: "optdesc.decimals1" },
                        { value: "2", label: "2", labelSuffixKey: "optsuffix.decimals2", descKey: "optdesc.decimals2" },
                    ],
                    groupKey: "subsec.views",
                },
                {
                    path: "textShorten.views.suffixes.k",
                    labelKey: "field.suffixK",
                    kind: "text",
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.views.suffixes.M",
                    labelKey: "field.suffixM",
                    kind: "text",
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.views.suffixes.B",
                    labelKey: "field.suffixB",
                    kind: "text",
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.views.suffixes.T",
                    labelKey: "field.suffixT",
                    kind: "text",
                    groupKey: "subsec.views",
                    disabledBy: { path: "textShorten.views.decimals", equals: VIEWS_DECIMALS_OFF },
                },
                {
                    path: "textShorten.shortenDate",
                    labelKey: "field.shortenDate",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateGap",
                    labelKey: "field.dateGapLabel",
                    kind: "segmented",
                    options: GAP_OPTIONS,
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateGapPx",
                    labelKey: "field.dateGapPx",
                    kind: "stepper",
                    min: UNIT_GAP_PX_MIN,
                    max: UNIT_GAP_PX_MAX,
                    step: 1,
                    unit: "px",
                    visibleWhen: { path: "textShorten.dateGap", equals: "custom" },
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.icons.dateIcon",
                    labelKey: "field.dateIcon",
                    kind: "segmented",
                    bool: true,
                    options: SHOW_OPTIONS,
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.years",
                    labelKey: "field.years",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.yearsPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.months",
                    labelKey: "field.months",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.monthsPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.weeks",
                    labelKey: "field.weeks",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.weeksPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.days",
                    labelKey: "field.days",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.daysPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.hours",
                    labelKey: "field.hours",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.hoursPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.dateFormats.minutes",
                    labelKey: "field.minutes",
                    kind: "text",
                    pluralPath: "textShorten.dateFormats.minutesPlural",
                    groupKey: "subsec.date",
                },
                {
                    path: "textShorten.icons.sizeEm",
                    labelKey: "field.metaIconSize",
                    kind: "stepper",
                    min: 0.5,
                    max: 2,
                    step: 0.1,
                    unit: "em",
                    groupKey: "subsec.icons",
                },
            ],
        },
    ],
    menubar: [
        {
            id: "masthead-left",
            toggleKey: "styling.masthead.leftEnabled",
            fields: [
                {
                    path: "styling.masthead.logoMode",
                    labelKey: "field.logoMode",
                    kind: "segmented",
                    options: LOGO_MODES,
                },
            ],
        },
        {
            id: "masthead-search",
            toggleKey: "styling.masthead.searchEnabled",
            fields: [
                {
                    path: "styling.masthead.searchWidthPct",
                    labelKey: "field.searchWidth",
                    kind: "stepper",
                    min: 20,
                    max: 80,
                    step: 1,
                    unit: "vw",
                },
                {
                    path: "styling.masthead.hideSearchButton",
                    labelKey: "field.hideSearchButton",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                },
                {
                    path: "styling.masthead.hideMicButton",
                    labelKey: "field.hideMicButton",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                },
            ],
        },
        {
            id: "masthead-right",
            toggleKey: "styling.masthead.rightEnabled",
            fields: [
                {
                    path: "styling.masthead.hideCreateButton",
                    labelKey: "field.hideCreateButton",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                },
                {
                    path: "styling.masthead.hideNotification",
                    labelKey: "field.hideNotification",
                    kind: "select",
                    options: NOTIFICATIONS,
                },
            ],
        },
        {
            id: "masthead-buttons",
            toggleKey: "styling.masthead.buttonsEnabled",
            extraPaths: ["styling.masthead.buttonOrder"],
            fields: mastheadButtonFields,
        },
        {
            id: "masthead-styling",
            toggleKey: "styling.masthead.stylingEnabled",
            fields: [
                {
                    path: "styling.masthead.logoSpacing",
                    labelKey: "field.logoSpacing",
                    kind: "stepper",
                    min: 0,
                    max: 5,
                    step: 0.1,
                    unit: "rem",
                    unitPath: "styling.masthead.logoSpacingUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                },
                {
                    path: "styling.masthead.buttonSpacing",
                    labelKey: "field.buttonSpacing",
                    kind: "stepper",
                    min: 0,
                    max: 2,
                    step: 0.05,
                    unit: "rem",
                    unitPath: "styling.masthead.buttonSpacingUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                },
                {
                    path: "styling.masthead.rightSpacing",
                    labelKey: "field.rightSpacing",
                    kind: "stepper",
                    min: 0,
                    max: 5,
                    step: 0.1,
                    unit: "rem",
                    unitPath: "styling.masthead.rightSpacingUnit",
                    unitAlternatives: REM_PX_ALTERNATIVE,
                },
                {
                    path: "styling.masthead.leftBarAlign",
                    labelKey: "field.leftBarAlign",
                    kind: "select",
                    options: [
                        o("logo", "opt.barAlignLogo", "optdesc.barAlignLogo"),
                        o("center", "opt.barAlignCenter", "optdesc.barAlignCenter"),
                        o("search", "opt.barAlignSearchLeft", "optdesc.barAlignSearchLeft"),
                    ],
                },
                {
                    path: "styling.masthead.rightBarAlign",
                    labelKey: "field.rightBarAlign",
                    kind: "select",
                    options: [
                        o("buttons", "opt.barAlignButtons", "optdesc.barAlignButtons"),
                        o("center", "opt.barAlignCenter", "optdesc.barAlignCenter"),
                        o("search", "opt.barAlignSearch", "optdesc.barAlignSearch"),
                    ],
                },
                {
                    path: "styling.masthead.toprowOpacityIdle",
                    labelKey: "field.toprowOpacityIdle",
                    kind: "select",
                    options: MASTHEAD_OPACITY_OPTIONS,
                    num: true,
                },
                {
                    path: "styling.masthead.toprowAnimSpeed",
                    labelKey: "field.toprowAnimSpeed",
                    kind: "select",
                    options: MASTHEAD_ANIM_OPTIONS,
                    num: true,
                    disabledBy: { path: "styling.masthead.toprowOpacityIdle", equals: 100 },
                },
            ],
        },
    ],
    "guide-sidebar": [
        {
            id: "guide-verhalten",
            // * Guide master gate: consumed by the guide feature (next core).
            toggleKey: "guide.enabled",
            toggleLabelKey: "field.guideEnabled",
            fields: [
                {
                    path: "guide.openOnStart",
                    labelKey: "field.guideOpenOnStart",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    disabledBy: {
                        anyOf: [
                            { path: "guide.surface", notEquals: "drawer-only" },
                            { path: "guide.launcher", equals: "hidden" },
                            { path: "guide.presentation", equals: "pinned" },
                        ],
                    },
                },
                {
                    path: "guide.surface",
                    labelKey: "field.guideSurface",
                    kind: "select",
                    options: [
                        o("standard", "opt.guideSurfaceStandard", "optdesc.guideSurfaceStandard"),
                        o("drawer-only", "opt.guideSurfaceDrawer", "optdesc.guideSurfaceDrawer"),
                        o("hidden", "opt.guideSurfaceHidden", "optdesc.guideSurfaceHidden"),
                    ],
                },
                {
                    path: "guide.presentation",
                    labelKey: "field.guidePresentation",
                    kind: "select",
                    options: [
                        o("docked", "opt.guidePresentationDocked", "optdesc.guidePresentationDocked"),
                        o("float", "opt.guidePresentationFloat", "optdesc.guidePresentationFloat"),
                        o("pinned", "opt.guidePresentationPinned", "optdesc.guidePresentationPinned"),
                    ],
                    disabledBy: { path: "guide.surface", oneOf: ["standard", "hidden"] },
                },
                {
                    path: "guide.launcher",
                    labelKey: "field.guideLauncher",
                    kind: "select",
                    options: [
                        o("native", "opt.guideLauncherNative", "optdesc.guideLauncherNative"),
                        o("hidden", "opt.guideLauncherHidden", "optdesc.guideLauncherHidden"),
                    ],
                    // * Stay interactive while pinned: choosing native exits pinned to docked.
                    disabledBy: { path: "guide.surface", equals: "hidden" },
                },
            ],
        },
        {
            id: "guide-ausgeklappt",
            // * No own gate exists — depend on the guide master or a hidden surface.
            disabledBy: {
                anyOf: [
                    { path: "guide.enabled", equals: false },
                    { path: "guide.surface", equals: "hidden" },
                ],
            },
            fields: [
                {
                    path: "guide.width",
                    labelKey: "field.guideWidth",
                    kind: "select",
                    options: [
                        o("default", "opt.guideWidthDefault", undefined, { labelSuffix: "(240px)" }),
                        o("compact", "opt.guideWidthCompact", undefined, { labelSuffix: "(200px)" }),
                        o("large", "opt.guideWidthLarge", undefined, { labelSuffix: "(280px)" }),
                    ],
                },
                {
                    path: "guide.showFooter",
                    labelKey: "field.guideShowFooter",
                    kind: "segmented",
                    bool: true,
                    options: SHOW_OPTIONS,
                },
            ],
        },
        {
            id: "guide-eingeklappt",
            disabledBy: { path: "guide.enabled", equals: false },
            fields: [
                {
                    path: "guide.miniGuide.iconOnly",
                    labelKey: "field.guideMiniText",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    disabledBy: { path: "guide.surface", notEquals: "standard" },
                },
            ],
        },
        {
            id: "guide-group-order",
            extraPaths: ["guide.entries.groups.order"],
            disabledBy: { path: "guide.enabled", equals: false },
            // * Pure reorder surface: the per-group hide gate lives in each group card header.
            fields: [],
        },
        ...guideGroupSections,
        {
            id: "guide-showmore",
            disabledBy: {
                anyOf: [
                    { path: "guide.enabled", equals: false },
                    { path: "guide.surface", equals: "hidden" },
                ],
            },
            fields: [
                {
                    path: "guide.showMoreButton",
                    labelKey: "field.guideShowMoreButton",
                    kind: "segmented",
                    bool: true,
                    options: SHOW_OPTIONS,
                },
                {
                    path: "guide.showMoreDefault",
                    labelKey: "field.guideShowMoreDefault",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    disabledBy: { path: "guide.showMoreButton", equals: false },
                },
            ],
        },
    ],
    "feed-chips": [
        {
            id: "chips-mode",
            fields: [
                {
                    path: "chipSettings.mode",
                    labelKey: "field.chipSettingsMode",
                    kind: "segmented",
                    options: CHIP_SETTINGS_MODES,
                },
            ],
        },
        {
            id: "chips-home-scroll",
            // * Home-only behaviour, independent of the scope mode. Visible while the effective
            //   home slice (per-surface or shared uniform) is enabled.
            visibleWhen: {
                anyOf: [
                    {
                        allOf: [
                            { path: "chipSettings.mode", equals: "separate" },
                            { path: "feedChips.enabled", equals: true },
                        ],
                    },
                    {
                        allOf: [
                            { path: "chipSettings.mode", equals: "uniform" },
                            { path: "chipSettings.uniform.enabled", equals: true },
                        ],
                    },
                ],
            },
            fields: [
                {
                    path: "chipSettings.homeScroll",
                    labelKey: "field.chipsHomeScroll",
                    kind: "segmented",
                    options: CHIP_HOME_SCROLL,
                    keywords: ["startseite", "home", "scrollen", "fixiert", "sticky", "mitscrollend"],
                },
            ],
        },
        {
            id: "chips-uniform",
            toggleKey: "chipSettings.uniform.enabled",
            visibleWhen: { path: "chipSettings.mode", equals: "uniform" },
            fields: [
                {
                    path: "chipSettings.uniform.layout",
                    labelKey: "field.chipsLayout",
                    kind: "select",
                    options: CHIP_LAYOUT,
                },
                {
                    path: "chipSettings.uniform.chipSize",
                    labelKey: "field.chipSize",
                    kind: "select",
                    options: CHIP_SIZES,
                },
                {
                    path: "chipSettings.uniform.chipSizeCustom",
                    labelKey: "field.chipSizeCustom",
                    kind: "stepper",
                    min: CHIP_SIZE_CUSTOM_MIN,
                    max: CHIP_SIZE_CUSTOM_MAX,
                    step: CHIP_SIZE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: { path: "chipSettings.uniform.chipSize", equals: "custom" },
                },
                {
                    path: "chipSettings.uniform.align",
                    labelKey: "field.chipAlign",
                    kind: "select",
                    options: CHIP_ALIGN,
                    visibleWhen: { path: "chipSettings.uniform.layout", equals: "stack" },
                },
                {
                    path: "chipSettings.uniform.activeColor",
                    labelKey: "field.chipsActiveColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                },
                {
                    path: "chipSettings.uniform.activeColorHex",
                    labelKey: "field.chipsActiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "chipSettings.uniform.activeColor", equals: "custom" },
                },
                {
                    path: "chipSettings.uniform.inactiveColor",
                    labelKey: "field.chipsInactiveColor",
                    kind: "select",
                    options: INACTIVE_COLOR_OPTIONS,
                    swatchRole: "inactive",
                },
                {
                    path: "chipSettings.uniform.inactiveColorHex",
                    labelKey: "field.chipsInactiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "chipSettings.uniform.inactiveColor", equals: "custom" },
                },
            ],
        },
        {
            id: "chips-home",
            toggleKey: "feedChips.enabled",
            visibleWhen: { path: "chipSettings.mode", equals: "separate" },
            fields: [
                { path: "feedChips.layout", labelKey: "field.chipsLayout", kind: "select", options: CHIP_LAYOUT },
                {
                    path: "feedChips.chipSize",
                    labelKey: "field.chipSize",
                    kind: "select",
                    options: CHIP_SIZES,
                },
                {
                    path: "feedChips.chipSizeCustom",
                    labelKey: "field.chipSizeCustom",
                    kind: "stepper",
                    min: CHIP_SIZE_CUSTOM_MIN,
                    max: CHIP_SIZE_CUSTOM_MAX,
                    step: CHIP_SIZE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: { path: "feedChips.chipSize", equals: "custom" },
                },
                {
                    path: "feedChips.align",
                    labelKey: "field.chipAlign",
                    kind: "select",
                    options: CHIP_ALIGN,
                    visibleWhen: { path: "feedChips.layout", equals: "stack" },
                },
                {
                    path: "feedChips.activeColor",
                    labelKey: "field.chipsActiveColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                },
                {
                    path: "feedChips.activeColorHex",
                    labelKey: "field.chipsActiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "feedChips.activeColor", equals: "custom" },
                },
                {
                    path: "feedChips.inactiveColor",
                    labelKey: "field.chipsInactiveColor",
                    kind: "select",
                    options: INACTIVE_COLOR_OPTIONS,
                    swatchRole: "inactive",
                },
                {
                    path: "feedChips.inactiveColorHex",
                    labelKey: "field.chipsInactiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "feedChips.inactiveColor", equals: "custom" },
                },
            ],
        },
        {
            id: "chips-watch",
            toggleKey: "watchChips.enabled",
            visibleWhen: { path: "chipSettings.mode", equals: "separate" },
            fields: [
                {
                    path: "watchChips.layout",
                    labelKey: "field.chipsWatchLayout",
                    kind: "select",
                    options: CHIP_LAYOUT,
                },
                {
                    path: "watchChips.chipSize",
                    labelKey: "field.chipSize",
                    kind: "select",
                    options: CHIP_SIZES,
                },
                {
                    path: "watchChips.chipSizeCustom",
                    labelKey: "field.chipSizeCustom",
                    kind: "stepper",
                    min: CHIP_SIZE_CUSTOM_MIN,
                    max: CHIP_SIZE_CUSTOM_MAX,
                    step: CHIP_SIZE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: { path: "watchChips.chipSize", equals: "custom" },
                },
                {
                    path: "watchChips.align",
                    labelKey: "field.chipAlign",
                    kind: "select",
                    options: CHIP_ALIGN,
                    visibleWhen: { path: "watchChips.layout", equals: "stack" },
                },
                {
                    path: "watchChips.activeColor",
                    labelKey: "field.chipsWatchActiveColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                },
                {
                    path: "watchChips.activeColorHex",
                    labelKey: "field.chipsWatchActiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "watchChips.activeColor", equals: "custom" },
                },
                {
                    path: "watchChips.inactiveColor",
                    labelKey: "field.chipsWatchInactiveColor",
                    kind: "select",
                    options: INACTIVE_COLOR_OPTIONS,
                    swatchRole: "inactive",
                },
                {
                    path: "watchChips.inactiveColorHex",
                    labelKey: "field.chipsWatchInactiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "watchChips.inactiveColor", equals: "custom" },
                },
            ],
        },
        {
            id: "chips-channel",
            toggleKey: "channelChips.enabled",
            visibleWhen: { path: "chipSettings.mode", equals: "separate" },
            fields: [
                {
                    path: "channelChips.layout",
                    labelKey: "field.chipsChannelLayout",
                    kind: "select",
                    options: CHIP_LAYOUT,
                },
                {
                    path: "channelChips.chipSize",
                    labelKey: "field.chipSize",
                    kind: "select",
                    options: CHIP_SIZES,
                },
                {
                    path: "channelChips.chipSizeCustom",
                    labelKey: "field.chipSizeCustom",
                    kind: "stepper",
                    min: CHIP_SIZE_CUSTOM_MIN,
                    max: CHIP_SIZE_CUSTOM_MAX,
                    step: CHIP_SIZE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: { path: "channelChips.chipSize", equals: "custom" },
                },
                {
                    path: "channelChips.align",
                    labelKey: "field.chipAlign",
                    kind: "select",
                    options: CHIP_ALIGN,
                    visibleWhen: { path: "channelChips.layout", equals: "stack" },
                },
                {
                    path: "channelChips.activeColor",
                    labelKey: "field.chipsChannelActiveColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                },
                {
                    path: "channelChips.activeColorHex",
                    labelKey: "field.chipsChannelActiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "channelChips.activeColor", equals: "custom" },
                },
                {
                    path: "channelChips.inactiveColor",
                    labelKey: "field.chipsChannelInactiveColor",
                    kind: "select",
                    options: INACTIVE_COLOR_OPTIONS,
                    swatchRole: "inactive",
                },
                {
                    path: "channelChips.inactiveColorHex",
                    labelKey: "field.chipsChannelInactiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "channelChips.inactiveColor", equals: "custom" },
                },
            ],
        },
        {
            id: "chips-history",
            toggleKey: "historyChips.enabled",
            visibleWhen: { path: "chipSettings.mode", equals: "separate" },
            fields: [
                {
                    path: "historyChips.layout",
                    labelKey: "field.chipsHistoryLayout",
                    kind: "select",
                    options: CHIP_LAYOUT,
                },
                {
                    path: "historyChips.chipSize",
                    labelKey: "field.chipSize",
                    kind: "select",
                    options: CHIP_SIZES,
                },
                {
                    path: "historyChips.chipSizeCustom",
                    labelKey: "field.chipSizeCustom",
                    kind: "stepper",
                    min: CHIP_SIZE_CUSTOM_MIN,
                    max: CHIP_SIZE_CUSTOM_MAX,
                    step: CHIP_SIZE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: { path: "historyChips.chipSize", equals: "custom" },
                },
                {
                    path: "historyChips.align",
                    labelKey: "field.chipAlign",
                    kind: "select",
                    options: CHIP_ALIGN,
                    visibleWhen: { path: "historyChips.layout", equals: "stack" },
                },
                {
                    path: "historyChips.activeColor",
                    labelKey: "field.chipsHistoryActiveColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                },
                {
                    path: "historyChips.activeColorHex",
                    labelKey: "field.chipsHistoryActiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "historyChips.activeColor", equals: "custom" },
                },
                {
                    path: "historyChips.inactiveColor",
                    labelKey: "field.chipsHistoryInactiveColor",
                    kind: "select",
                    options: INACTIVE_COLOR_OPTIONS,
                    swatchRole: "inactive",
                },
                {
                    path: "historyChips.inactiveColorHex",
                    labelKey: "field.chipsHistoryInactiveColorHex",
                    kind: "text",
                    visibleWhen: { path: "historyChips.inactiveColor", equals: "custom" },
                },
            ],
        },
    ],
    startpage: [
        {
            id: "startpage-grid",
            toggleKey: "startpage.enabled",
            fields: [
                {
                    path: "startpage.columnsPreset",
                    labelKey: "field.gridColumnsPreset",
                    kind: "select",
                    options: GRID_COLUMNS,
                },
                {
                    path: "startpage.customColumns",
                    labelKey: "field.gridCustomColumns",
                    kind: "stepper",
                    min: 1,
                    max: 10,
                    step: 1,
                    // * Hidden (not disabled) unless the preset is "custom" — a disabled
                    //   stepper that never applies reads as broken UI.
                    visibleWhen: { path: "startpage.columnsPreset", equals: "custom" },
                },
                {
                    path: "startpage.columnMode",
                    labelKey: "field.gridColumnMode",
                    kind: "select",
                    options: GRID_MODES,
                    // * "default" is YouTube's own responsive grid — a mode would be a lie.
                    dependsOn: {
                        path: "startpage.columnsPreset",
                        notEquals: "default",
                        reasonKey: "hint.gridModeNative",
                    },
                    keywords: ["responsive", "dynamisch", "dynamisch/statisch"],
                },
                {
                    path: "startpage.baseWidth",
                    labelKey: "field.gridBaseWidth",
                    kind: "stepper",
                    min: MIN_BASE_WIDTH,
                    max: MAX_BASE_WIDTH,
                    step: 40,
                    unit: "px",
                    visibleWhen: { path: "startpage.columnMode", equals: "dynamic" },
                    keywords: ["breakpoint", "referenzbreite", "viewport"],
                },
            ],
        },
    ],
    history: [
        {
            id: "history-layout",
            fields: [
                {
                    path: "history.layout",
                    labelKey: "field.historyLayout",
                    kind: "segmented",
                    options: HISTORY_LAYOUT,
                    keywords: ["verlauf", "history", "liste", "grid", "karten", "layout"],
                },
                {
                    path: "history.columns",
                    labelKey: "field.historyColumns",
                    kind: "stepper",
                    min: HISTORY_COLUMNS_MIN,
                    max: HISTORY_COLUMNS_MAX,
                    step: 1,
                    visibleWhen: { path: "history.layout", equals: "grid" },
                    keywords: ["spalten", "columns", "grid"],
                },
            ],
        },
        {
            id: "history-headings",
            fields: [
                {
                    path: "history.showTitleIcon",
                    labelKey: "field.historyTitleIcon",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    keywords: ["icon", "symbol", "titel", "überschrift", "verlauf", "history", "wiedergabeverlauf"],
                },
                {
                    path: "history.showDayDivider",
                    labelKey: "field.historyDayDivider",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    keywords: [
                        "trenner",
                        "linie",
                        "divider",
                        "tag",
                        "tage",
                        "heute",
                        "gestern",
                        "überschrift",
                        "verlauf",
                    ],
                },
                {
                    path: "history.dayDividerColor",
                    labelKey: "field.historyDayDividerColor",
                    kind: "segmented",
                    options: DAY_DIVIDER_COLOR_OPTIONS,
                    visibleWhen: { path: "history.showDayDivider", truthy: true },
                    keywords: ["farbe", "color", "rot", "red", "grau", "gray", "trenner", "divider"],
                },
            ],
        },
        {
            id: "history-shorts",
            fields: [
                {
                    path: "history.hideShorts",
                    labelKey: "field.historyShorts",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    keywords: ["shorts", "kurzvideos", "ausblenden", "verborgen", "verlauf", "history", "reel"],
                },
            ],
        },
        {
            id: "history-secondary",
            fields: [
                {
                    path: "history.hideSecondary",
                    labelKey: "field.historySecondary",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    keywords: [
                        "rechte spalte",
                        "seitenleiste",
                        "sidebar",
                        "rail",
                        "sekundär",
                        "verlauf",
                        "history",
                        "ausblenden",
                    ],
                },
            ],
        },
    ],
    "watch-page": [
        {
            id: "watch-layout",
            toggleKey: "watchPage.enabled",
            fields: [
                {
                    path: "watchPage.cinemaExpanded",
                    labelKey: "field.cinemaExpanded",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    keywords: ["kino", "kinomodus", "theater", "theatre", "player", "höhe", "height", "vh"],
                },
                {
                    path: "watchPage.actionsAlign",
                    labelKey: "field.actionsAlign",
                    kind: "select",
                    options: ACTION_ALIGN,
                },
                {
                    path: "watchPage.actionsGap",
                    labelKey: "field.actionsGap",
                    kind: "stepper",
                    min: WATCH_ACTIONS_GAP_MIN,
                    max: WATCH_ACTIONS_GAP_MAX,
                    step: WATCH_ACTIONS_GAP_STEP,
                    unit: "px",
                    visibleWhen: { path: "watchPage.actionsAlign", equals: "left" },
                    keywords: ["abstand", "gap", "kanal", "channel", "aktionen", "actions"],
                },
                {
                    path: "watchPage.hideLikeDislike",
                    labelKey: "field.hideLikeDislike",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                },
                {
                    path: "watchPage.shareButton",
                    labelKey: "field.shareButton",
                    kind: "select",
                    options: ACTION_BUTTONS,
                },
                { path: "watchPage.saveButton", labelKey: "field.saveButton", kind: "select", options: ACTION_BUTTONS },
                {
                    path: "watchPage.downloadButton",
                    labelKey: "field.downloadButton",
                    kind: "select",
                    options: ACTION_BUTTONS,
                },
                {
                    path: "watchPage.thanksButton",
                    labelKey: "field.thanksButton",
                    kind: "select",
                    options: ACTION_BUTTONS,
                },
                {
                    path: "watchPage.descriptionClickFold",
                    labelKey: "field.descriptionClickFold",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                },
                {
                    path: "watchPage.descriptionLines",
                    labelKey: "field.descriptionLines",
                    kind: "select",
                    options: DESC_LINES,
                },
                {
                    path: "watchPage.chatReplayButton",
                    labelKey: "field.chatReplayButton",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    keywords: ["chat", "chatwiedergabe", "livestream", "replay", "teaser", "panel", "button"],
                },
            ],
        },
        {
            id: "watch-secondary",
            toggleKey: "watchSecondary.enabled",
            fields: [
                {
                    path: "watchSecondary.layoutMode",
                    labelKey: "field.secondaryLayoutMode",
                    kind: "select",
                    options: SECONDARY_LAYOUT_MODES,
                    keywords: [
                        "spalte",
                        "layout",
                        "anordnung",
                        "column",
                        "stacked",
                        "side-by-side",
                        "tabs",
                        "tab",
                        "kommentare",
                        "comments",
                        "empfehlungen",
                        "recommendations",
                    ],
                },
                {
                    path: "watchSecondary.extrasMode",
                    labelKey: "field.secondaryExtrasMode",
                    kind: "select",
                    options: SECONDARY_EXTRAS_MODES,
                    // * Extras placement has no meaning outside the tab host.
                    visibleWhen: { path: "watchSecondary.layoutMode", equals: "tabs" },
                    keywords: ["chat", "playlist", "extras", "tab"],
                },
                {
                    path: "watchSecondary.width",
                    labelKey: "field.secondaryWidth",
                    kind: "stepper",
                    min: WATCH_SECONDARY_WIDTH_MIN,
                    step: WATCH_SECONDARY_WIDTH_STEP,
                    unit: "px",
                    unitMode: "storage",
                    units: WATCH_SECONDARY_UNITS,
                    unitPath: "watchSecondary.widthUnit",
                    // * A stacked page and the tab host have no column width: the field is
                    //   hidden, not disabled — an inactive control with a hint was more noise
                    //   than information.
                    // * Only the forced two-column layout has a column width; `dynamic`
                    //   is YouTube-native and applies no width.
                    visibleWhen: { path: "watchSecondary.layoutMode", equals: "horizontal" },
                },
                {
                    path: "watchSecondary.enforce",
                    labelKey: "field.secondaryEnforce",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    keywords: ["gutter", "seitenrand", "padding", "erzwingen", "enforce", "standard", "embed"],
                },
                {
                    path: "watchSecondary.extraWidth",
                    labelKey: "field.secondaryExtraWidth",
                    kind: "stepper",
                    min: WATCH_SECONDARY_EXTRA_WIDTH_MIN,
                    step: WATCH_SECONDARY_EXTRA_WIDTH_STEP,
                    unit: "px",
                    unitMode: "storage",
                    units: WATCH_SECONDARY_UNITS,
                    unitPath: "watchSecondary.extraWidthUnit",
                    keywords: ["breite", "extra", "gutter", "seitenrand", "padding", "viewport", "embed"],
                },
                {
                    path: "watchSecondary.itemCount",
                    labelKey: "field.secondaryItemCount",
                    kind: "stepper",
                    min: WATCH_SECONDARY_ITEM_MIN,
                    max: WATCH_SECONDARY_ITEM_MAX,
                    step: 1,
                    // * The item limit exists only in the stacked/tab layouts; `dynamic`
                    //   is YouTube-native and `horizontal` keeps the native continuation.
                    visibleWhen: { path: "watchSecondary.layoutMode", oneOf: ["vertical", "tabs"] },
                    keywords: ["anzahl", "items", "empfehlungen", "show more", "mehr anzeigen", "limit"],
                },
                {
                    path: "watchSecondary.itemCountMode",
                    labelKey: "field.secondaryItemCountMode",
                    kind: "select",
                    options: GRID_MODES,
                    visibleWhen: { path: "watchSecondary.layoutMode", oneOf: ["vertical", "tabs"] },
                    keywords: ["statisch", "dynamisch", "referenz", "responsive"],
                },
                {
                    path: "watchSecondary.itemBaseWidth",
                    labelKey: "field.secondaryItemBaseWidth",
                    kind: "stepper",
                    min: MIN_BASE_WIDTH,
                    max: MAX_BASE_WIDTH,
                    step: 40,
                    unit: "px",
                    visibleWhen: {
                        allOf: [
                            { path: "watchSecondary.layoutMode", oneOf: ["vertical", "tabs"] },
                            { path: "watchSecondary.itemCountMode", equals: "dynamic" },
                        ],
                    },
                    keywords: ["referenzbreite", "breakpoint", "viewport"],
                },
            ],
        },
    ],
    "ads-promotions": [
        {
            id: "promo-hide",
            fields: [
                {
                    path: "ads.promo.mode",
                    labelKey: "field.ads.promo.mode",
                    kind: "segmented",
                    options: ADS_MODE_OPTIONS,
                },
                {
                    path: "ads.promo.hidePremiumBanner",
                    labelKey: "ads.promo.hidePremiumBanner",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
                {
                    path: "ads.promo.hideBrandVideoPromo",
                    labelKey: "ads.promo.hideBrandVideoPromo",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
                {
                    path: "ads.promo.hideBigScreenAds",
                    labelKey: "ads.promo.hideBigScreenAds",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
                {
                    path: "ads.promo.hideFilmOffers",
                    labelKey: "ads.promo.hideFilmOffers",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
                {
                    path: "ads.promo.hideSuggestedBy",
                    labelKey: "ads.promo.hideSuggestedBy",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
                {
                    path: "ads.promo.hideVideoProducts",
                    labelKey: "ads.promo.hideVideoProducts",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.promo.mode", equals: "granular" },
                },
            ],
        },
        {
            id: "shelves",
            fields: [
                {
                    path: "ads.shelves.mode",
                    labelKey: "field.ads.shelves.mode",
                    kind: "segmented",
                    options: ADS_MODE_OPTIONS,
                },
                {
                    path: "ads.shelves.hideDiscoverSection",
                    labelKey: "ads.shelves.hideDiscoverSection",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hideShortsShelf",
                    labelKey: "ads.shelves.hideShortsShelf",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hideGameShelves",
                    labelKey: "ads.shelves.hideGameShelves",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hideDynamicGameShelves",
                    labelKey: "ads.shelves.hideDynamicGameShelves",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hidePlayablesShelf",
                    labelKey: "ads.shelves.hidePlayablesShelf",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hideContinueWatchingShelf",
                    labelKey: "ads.shelves.hideContinueWatchingShelf",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
                {
                    path: "ads.shelves.hideMixShelves",
                    labelKey: "ads.shelves.hideMixShelves",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.shelves.mode", equals: "granular" },
                },
            ],
        },
        {
            id: "survey",
            fields: [
                {
                    path: "ads.survey.mode",
                    labelKey: "field.ads.survey.mode",
                    kind: "segmented",
                    options: ADS_MODE_OPTIONS,
                },
                {
                    path: "ads.survey.hideInlineSurvey",
                    labelKey: "ads.survey.hideInlineSurvey",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.survey.mode", equals: "granular" },
                },
                {
                    path: "ads.survey.hideRecommendationSurvey",
                    labelKey: "ads.survey.hideRecommendationSurvey",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.survey.mode", equals: "granular" },
                },
            ],
        },
        {
            id: "membership",
            fields: [
                {
                    path: "ads.membership.mode",
                    labelKey: "field.ads.membership.mode",
                    kind: "segmented",
                    options: ADS_MODE_OPTIONS,
                },
                {
                    path: "ads.membership.hideMemberOnly",
                    labelKey: "ads.membership.hideMemberOnly",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.membership.mode", equals: "granular" },
                },
                {
                    path: "ads.membership.hideMemberButton",
                    labelKey: "field.hideMemberButton",
                    kind: "segmented",
                    bool: true,
                    options: VISIBILITY_OPTIONS,
                    visibleWhen: { path: "ads.membership.mode", equals: "granular" },
                },
            ],
        },
    ],
    custom: [
        {
            id: "scroll-toasts",
            toggleKey: "scrollToast.enabled",
            toggleLabelKey: "field.scrollToastEnabled",
            fields: [
                {
                    path: "scrollToast.top",
                    labelKey: "field.scrollToastTop",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["scroll", "toast", "oben", "top", "chip"],
                },
                {
                    path: "scrollToast.bottom",
                    labelKey: "field.scrollToastBottom",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["scroll", "toast", "unten", "bottom", "chip"],
                },
                {
                    path: "scrollToast.position",
                    labelKey: "field.scrollToastPosition",
                    kind: "segmented",
                    options: SCROLL_TOAST_POSITION_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["position", "ausrichtung", "links", "zentriert", "rechts", "edge"],
                },
                {
                    path: "scrollToast.size",
                    labelKey: "field.scrollToastSize",
                    kind: "segmented",
                    options: SCROLL_TOAST_SIZE_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["größe", "size", "chip", "höhe", "height", "klein", "groß"],
                },
                {
                    path: "scrollToast.sizeCustom",
                    labelKey: "field.scrollToastSizeCustom",
                    kind: "stepper",
                    min: SCROLL_TOAST_SIZE_CUSTOM_MIN,
                    max: SCROLL_TOAST_SIZE_CUSTOM_MAX,
                    step: SCROLL_TOAST_SIZE_CUSTOM_STEP,
                    unit: "px",
                    unitMode: "storage",
                    units: SCROLL_TOAST_SIZE_UNITS,
                    unitPath: "scrollToast.sizeCustomUnit",
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.size", equals: "custom" },
                        ],
                    },
                    keywords: ["größe", "size", "custom", "px", "rem", "vw"],
                },
                {
                    path: "scrollToast.edgeOffset",
                    labelKey: "field.scrollToastEdgeOffset",
                    kind: "stepper",
                    min: SCROLL_TOAST_EDGE_OFFSET_MIN,
                    max: SCROLL_TOAST_EDGE_OFFSET_MAX,
                    step: SCROLL_TOAST_EDGE_OFFSET_STEP,
                    unit: "px",
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["abstand", "rand", "edge", "offset", "margin"],
                },
                {
                    path: "scrollToast.tolerance",
                    labelKey: "field.scrollToastTolerance",
                    kind: "segmented",
                    options: SCROLL_TOAST_TOLERANCE_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["toleranz", "klick", "klickfläche", "treffer", "daneben", "tolerance"],
                },
                {
                    path: "scrollToast.toleranceCustom",
                    labelKey: "field.scrollToastToleranceCustom",
                    kind: "stepper",
                    min: SCROLL_TOAST_TOLERANCE_CUSTOM_MIN,
                    max: SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
                    step: SCROLL_TOAST_TOLERANCE_CUSTOM_STEP,
                    unit: "px",
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.tolerance", equals: "custom" },
                        ],
                    },
                    keywords: ["toleranz", "klick", "custom", "px", "treffer"],
                },
                {
                    path: "scrollToast.behaviour",
                    labelKey: "field.scrollToastBehaviour",
                    kind: "segmented",
                    options: SCROLL_TOAST_BEHAVIOURS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["verhalten", "hover", "scroll", "kombiniert", "always"],
                },
                {
                    path: "scrollToast.hoverRange",
                    labelKey: "field.scrollToastHoverRange",
                    kind: "segmented",
                    options: SCROLL_TOAST_RANGES,
                    // * Hover-only control: hidden for always/scroll (a dead range would be noise).
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.behaviour", oneOf: ["hover", "combined"] },
                        ],
                    },
                    keywords: ["hover", "reichweite", "zone", "range", "vh"],
                },
                {
                    path: "scrollToast.timeout",
                    labelKey: "field.scrollToastTimeout",
                    kind: "segmented",
                    options: SCROLL_TOAST_TIMEOUTS,
                    // * Only scroll-triggered chips auto-hide; hidden where it has no effect.
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.behaviour", oneOf: ["scroll", "combined"] },
                        ],
                    },
                    keywords: ["timeout", "ausblenden", "dauer", "sekunden"],
                },
                {
                    path: "scrollToast.style",
                    labelKey: "field.scrollToastStyle",
                    kind: "segmented",
                    options: SCROLL_TOAST_STYLES,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["stil", "style", "chip", "icon", "text", "button"],
                },
                {
                    path: "scrollToast.surface",
                    labelKey: "field.scrollToastSurface",
                    kind: "segmented",
                    options: SCROLL_TOAST_SURFACE_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["fläche", "hintergrund", "surface", "background", "chip"],
                },
                {
                    path: "scrollToast.color",
                    labelKey: "field.scrollToastColor",
                    kind: "select",
                    options: COLOR_OPTIONS,
                    swatchRole: "active",
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.surface", notEquals: "off" },
                        ],
                    },
                    keywords: ["farbe", "color", "chip", "preset", "rot", "blau", "grün"],
                },
                {
                    path: "scrollToast.colorHex",
                    labelKey: "field.chipsActiveColorHex",
                    kind: "text",
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.surface", notEquals: "off" },
                            { path: "scrollToast.color", equals: "custom" },
                        ],
                    },
                    keywords: ["farbe", "color", "hex", "custom"],
                },
                {
                    path: "scrollToast.shadow",
                    labelKey: "field.scrollToastShadow",
                    kind: "segmented",
                    options: SCROLL_TOAST_SHADOW_OPTIONS,
                    visibleWhen: { path: "scrollToast.enabled", truthy: true },
                    keywords: ["schatten", "shadow", "elevation", "abheben"],
                },
                {
                    path: "scrollToast.shadowSize",
                    labelKey: "field.scrollToastShadowSize",
                    kind: "segmented",
                    options: SCROLL_TOAST_SHADOW_SIZE_OPTIONS,
                    visibleWhen: {
                        allOf: [
                            { path: "scrollToast.enabled", truthy: true },
                            { path: "scrollToast.shadow", notEquals: "off" },
                        ],
                    },
                    keywords: ["schatten", "größe", "shadow", "size", "ausdehnung", "blur", "spread"],
                },
            ],
        },
    ],
    system: [
        {
            id: "tweaks",
            fields: [
                {
                    path: "system.tweaksEnabled",
                    labelKey: "field.tweaksEnabled",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    effect: "tweaks",
                },
                {
                    path: "system.anonymize",
                    labelKey: "field.anonymize",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                    effect: "anonymize",
                },
                {
                    path: "system.anonymizeBlur",
                    labelKey: "field.anonymizeBlur",
                    descKey: "field.anonymizeBlur.desc",
                    kind: "slider",
                    min: 2,
                    max: 50,
                    step: 1,
                    unit: "px",
                    visibleWhen: { path: "system.anonymize", truthy: true },
                },
            ],
        },
        {
            id: "panel",
            fields: [
                { path: "gui.locale", labelKey: "field.language", kind: "select", optionSource: "locale" },
                {
                    path: "gui.autosaveDelayMs",
                    labelKey: "field.autosaveDelay",
                    descKey: "field.autosaveDelay.desc",
                    kind: "segmented",
                    num: true,
                    options: [
                        {
                            value: "1000",
                            labelKey: "opt.autosaveFast",
                            descKey: "optdesc.autosaveFast",
                            labelSuffixMs: 1000,
                        },
                        {
                            value: "2000",
                            labelKey: "opt.autosaveNormal",
                            descKey: "optdesc.autosaveNormal",
                            labelSuffixMs: 2000,
                        },
                        {
                            value: "5000",
                            labelKey: "opt.autosaveSlow",
                            descKey: "optdesc.autosaveSlow",
                            labelSuffixMs: 5000,
                        },
                    ],
                    keywords: ["autosave", "delay", "speed", "speichern"],
                },
                {
                    path: "debug.autoOpen",
                    labelKey: "field.autoOpen",
                    kind: "segmented",
                    bool: true,
                    options: STATE_OPTIONS,
                },
                {
                    path: "gui.backdropOpacity",
                    labelKey: "field.backdropOpacity",
                    kind: "slider",
                    min: 0,
                    max: 100,
                    step: 5,
                    unit: "%",
                },
            ],
        },
        {
            id: "logging",
            fields: [
                {
                    path: "debug.logLevel",
                    labelKey: "field.verbosityLevel",
                    kind: "select",
                    optionSource: "logLevel",
                    effect: "logLevel",
                },
                {
                    path: "debug.report",
                    labelKey: "field.debugReport",
                    descKey: "field.debugReport.desc",
                    kind: "custom",
                    customId: "debug-report",
                    visibleWhen: { path: "debug.logLevel", equals: "debug" },
                },
            ],
        },
    ],
    about: [{ id: "about", fields: [] }],
};

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Dependencies — mixed policy
// ─────────────────────────────────────────────────────────────────────────────
// * Dead controls are locked; resolver invariants are auto-synced in the tab.
//   Keep these rules in sync with the feature files that consume the paths.

for (const section of CATALOG["feed-chips"]) {
    const layout = section.fields.find((field) => field.path.endsWith(".layout"));
    if (!layout) continue;
    for (const field of section.fields) {
        if (/(?:chipSize|chipSizeCustom|activeColor|activeColorHex|inactiveColor|inactiveColorHex)$/.test(field.path)) {
            field.disabledBy = { path: layout.path, equals: "hide" };
        }
    }
}

const viewsDateSection = CATALOG["video-item"].find((section) => section.id === "views-date");
if (viewsDateSection) {
    for (const field of viewsDateSection.fields) {
        if (
            field.path === "textShorten.dateGap" ||
            field.path === "textShorten.dateGapPx" ||
            field.path === "textShorten.icons.dateIcon" ||
            field.path.startsWith("textShorten.dateFormats.")
        ) {
            field.disabledBy = { path: "textShorten.shortenDate", equals: false };
        }
    }
}

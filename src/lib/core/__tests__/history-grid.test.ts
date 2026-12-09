import { describe, expect, it } from "vitest";
import {
    clampHistoryColumns,
    HISTORY_COLUMNS_HOST,
    HISTORY_DAY_HEADER,
    HISTORY_DAY_TITLE,
    HISTORY_DIVIDER_GRAY,
    HISTORY_DIVIDER_RED,
    HISTORY_PAGE_SCOPE,
    HISTORY_PAGE_TITLE,
    HISTORY_PRIMARY,
    HISTORY_SECONDARY,
    HISTORY_SHORTS_SHELF,
    historyCss,
    historyGridCss,
    historyGridFeature,
    historyHeadingsCss,
    historySecondaryCss,
    historyShortsCss,
} from "../features/history-grid";
import { HISTORY_ICON, iconDataUri } from "../mastheadIcons";
import { DEFAULT_SETTINGS, HISTORY_COLUMNS_DEFAULT, HISTORY_COLUMNS_MAX, HISTORY_COLUMNS_MIN } from "../settings";

/**
 * Tests for the history-grid feature — pure CSS builder (list vs. card grid).
 *
 * The builder owns no DOM: `layout: "list"` must emit nothing (YouTube-native rows), `grid`
 * must emit a scoped CSS grid plus the card reflow for the classic row and the lockup fallback.
 */
describe("history-grid feature", () => {
    describe("CSS generation", () => {
        it("emits no rules for the native list layout", () => {
            expect(historyGridCss({ layout: "list", columns: 4 })).toEqual([]);
        });

        it("emits no rules for an empty or malformed slice", () => {
            expect(historyGridCss(undefined)).toEqual([]);
            expect(historyGridCss(null)).toEqual([]);
            expect(historyGridCss({})).toEqual([]);
        });

        it("scopes the grid to the history browse page", () => {
            const rules = historyGridCss({ layout: "grid", columns: 4 }).join("\n");
            expect(rules).toContain(HISTORY_PAGE_SCOPE);
            expect(rules).toContain("ytd-item-section-renderer > #contents");
            expect(rules).toContain("display: grid !important");
        });

        it("uses the configured column count", () => {
            const rules = historyGridCss({ layout: "grid", columns: 3 }).join("\n");
            expect(rules).toContain("repeat(3, minmax(0, 1fr))");
        });

        it("reflows the classic row into a card", () => {
            const rules = historyGridCss({ layout: "grid", columns: 4 }).join("\n");
            expect(rules).toContain("#dismissible { display: flex !important; flex-direction: column");
            expect(rules).toContain("#thumbnail-container { width: 100% !important");
            expect(rules).toContain("#details { width: 100% !important");
            expect(rules).toContain("#meta { width: 100% !important");
        });

        it("forces the modern lockup host into the vertical card form", () => {
            const rules = historyGridCss({ layout: "grid", columns: 4 }).join("\n");
            expect(rules).toContain(
                ".ytLockupViewModelHost { display: flex !important; flex-direction: column !important; }",
            );
            expect(rules).toContain(".ytThumbnailViewModelHost { width: 100% !important");
        });

        it("spans continuation rows across the whole grid", () => {
            const rules = historyGridCss({ layout: "grid", columns: 4 }).join("\n");
            expect(rules).toContain("> ytd-continuation-item-renderer { grid-column: 1 / -1 !important; }");
        });

        it("spans the Shorts shelf across the whole grid while hideShorts is off", () => {
            // * Default hideShorts (false): the shelf stays visible, so it must not become one
            //   narrow card cell. The direct-child relationship is the documented history DOM.
            const rules = historyGridCss({ layout: "grid", columns: 4 }).join("\n");
            expect(rules).toContain(
                `${HISTORY_PAGE_SCOPE} ytd-item-section-renderer > #contents > ytd-reel-shelf-renderer`,
            );
            expect(rules).toContain("> ytd-reel-shelf-renderer { grid-column: 1 / -1 !important; }");
        });

        it("clamps an out-of-range column count defensively", () => {
            expect(historyGridCss({ layout: "grid", columns: 0 }).join("\n")).toContain("repeat(1,");
            expect(historyGridCss({ layout: "grid", columns: 99 }).join("\n")).toContain("repeat(8,");
            expect(historyGridCss({ layout: "grid", columns: 2.6 }).join("\n")).toContain("repeat(3,");
        });

        it("falls back to the shipped default for a non-numeric count", () => {
            expect(historyGridCss({ layout: "grid", columns: Number.NaN }).join("\n")).toContain(
                `repeat(${HISTORY_COLUMNS_DEFAULT},`,
            );
        });
    });

    describe("clampHistoryColumns", () => {
        it("keeps values inside the supported range", () => {
            expect(clampHistoryColumns(HISTORY_COLUMNS_MIN)).toBe(HISTORY_COLUMNS_MIN);
            expect(clampHistoryColumns(HISTORY_COLUMNS_MAX)).toBe(HISTORY_COLUMNS_MAX);
            expect(clampHistoryColumns(-5)).toBe(HISTORY_COLUMNS_MIN);
            expect(clampHistoryColumns(1e9)).toBe(HISTORY_COLUMNS_MAX);
            expect(clampHistoryColumns(Number.POSITIVE_INFINITY)).toBe(HISTORY_COLUMNS_DEFAULT);
        });
    });

    describe("page scope", () => {
        it("only dispatches on the history page", () => {
            expect(historyGridFeature.pages.history?.css).toBe(historyCss);
            expect(historyGridFeature.pages.home).toBeUndefined();
            expect(historyGridFeature.pages["*"]).toBeUndefined();
        });

        it("lists the history settings as live-apply keys", () => {
            expect(historyGridFeature.liveApplyKeys).toEqual([
                "history.layout",
                "history.columns",
                "history.hideShorts",
                "history.hideSecondary",
                "history.showTitleIcon",
                "history.showDayDivider",
                "history.dayDividerColor",
            ]);
        });

        it("owns the history settings slice", () => {
            expect(historyGridFeature.settingsPath).toBe("history");
        });

        it("defaults the day divider to the native gray palette", () => {
            expect(DEFAULT_SETTINGS.history.dayDividerColor).toBe("gray");
        });
    });

    describe("Heading icon and day divider", () => {
        it("emits no rules unless a heading flag is exactly true", () => {
            expect(historyHeadingsCss(undefined)).toEqual([]);
            expect(historyHeadingsCss(null)).toEqual([]);
            expect(historyHeadingsCss({})).toEqual([]);
            expect(historyHeadingsCss({ showTitleIcon: false, showDayDivider: false })).toEqual([]);
        });

        it("renders the masthead history glyph before the page title only", () => {
            const rules = historyHeadingsCss({ showTitleIcon: true }).join("\n");
            expect(rules).toContain(HISTORY_PAGE_TITLE);
            expect(rules).not.toContain(HISTORY_DAY_TITLE);
            expect(rules).toContain("display: flex !important");
            expect(rules).toContain("width: 1em !important");
            expect(rules).toContain("height: 1em !important");
            expect(rules).toContain("background-color: currentColor !important");
            expect(rules).toContain(iconDataUri(HISTORY_ICON));
        });

        it("never emits icon rules for the divider alone", () => {
            const rules = historyHeadingsCss({ showDayDivider: true }).join("\n");
            expect(rules).not.toContain(HISTORY_PAGE_TITLE);
            expect(rules).not.toContain("mask-image");
            expect(rules).not.toContain(iconDataUri(HISTORY_ICON));
        });

        it("anchors the divider to the day title's own line box", () => {
            const rules = historyHeadingsCss({ showDayDivider: true });
            const dayRule = rules.find((rule) => rule.startsWith(`${HISTORY_DAY_TITLE} {`));
            expect(dayRule).toBeDefined();
            expect(dayRule).toContain("display: flex !important");
            expect(dayRule).toContain("flex-direction: row !important");
            expect(dayRule).toContain("align-items: center !important");
            expect(dayRule).toContain("flex: 1 1 auto !important");
            expect(dayRule).toContain("align-self: stretch !important");
            expect(dayRule).toContain("min-width: 0 !important");
            expect(rules).toContain(
                `${HISTORY_DAY_TITLE}::before { content: "" !important; display: block !important; align-self: center !important; flex: 0 0 2em !important; height: 2px !important; background: ${HISTORY_DIVIDER_GRAY} !important; }`,
            );
            expect(rules).toContain(
                `${HISTORY_DAY_TITLE}::after { content: "" !important; align-self: center !important; flex: 1 1 auto !important; min-width: 0 !important; height: 2px !important; background: ${HISTORY_DIVIDER_GRAY} !important; }`,
            );
        });

        it("frames the day heading with a fixed lead and a flexible trail", () => {
            const rules = historyHeadingsCss({ showDayDivider: true, dayDividerColor: "red" });
            const lead = rules.find((rule) => rule.startsWith(`${HISTORY_DAY_TITLE}::before`));
            const trail = rules.find((rule) => rule.startsWith(`${HISTORY_DAY_TITLE}::after`));
            expect(lead).toBeDefined();
            expect(trail).toBeDefined();
            expect(lead).toContain("flex: 0 0 2em !important");
            expect(lead).toContain(`background: ${HISTORY_DIVIDER_RED} !important`);
            expect(lead).not.toContain("mask-image");
            expect(trail).toContain("flex: 1 1 auto !important");
            expect(trail).toContain(`background: ${HISTORY_DIVIDER_RED} !important`);
        });

        it("grows the day header shell without moving the divider onto it", () => {
            const rules = historyHeadingsCss({ showDayDivider: true });
            const headerRule = rules.find((rule) => rule.startsWith(`${HISTORY_DAY_HEADER} {`));
            expect(headerRule).toBeDefined();
            expect(headerRule).toContain("flex: 1 1 auto !important");
            expect(headerRule).toContain("align-self: stretch !important");
            expect(headerRule).toContain("min-width: 0 !important");
            expect(headerRule).not.toContain("display:");
            expect(headerRule).not.toContain("flex-direction");
            expect(rules.join("\n")).not.toContain(`${HISTORY_DAY_HEADER}::after`);
        });

        it("uses the native gray token by default and for unknown colors", () => {
            const defaults = historyHeadingsCss({ showDayDivider: true }).join("\n");
            expect(defaults).toContain(HISTORY_DIVIDER_GRAY);
            expect(defaults).not.toContain(HISTORY_DIVIDER_RED);
            const unknown = historyHeadingsCss({
                showDayDivider: true,
                dayDividerColor: "bogus" as never,
            }).join("\n");
            expect(unknown).toContain(HISTORY_DIVIDER_GRAY);
            expect(unknown).not.toContain(HISTORY_DIVIDER_RED);
        });

        it("uses YouTube brand red when selected", () => {
            const rules = historyHeadingsCss({ showDayDivider: true, dayDividerColor: "red" }).join("\n");
            expect(rules).toContain(HISTORY_DIVIDER_RED);
            expect(rules).not.toContain(HISTORY_DIVIDER_GRAY);
        });

        it("never emits a color rule without an active divider", () => {
            const rules = historyHeadingsCss({ dayDividerColor: "red" }).join("\n");
            expect(rules).not.toContain(HISTORY_DIVIDER_RED);
            expect(rules).not.toContain("::after");
        });

        it("keeps day headings free of the icon when only the icon is active", () => {
            const rules = historyHeadingsCss({ showTitleIcon: true }).join("\n");
            expect(rules).toContain(`${HISTORY_PAGE_TITLE}::before`);
            expect(rules).not.toContain(HISTORY_DAY_TITLE);
        });

        it("composes both heading options with the icon on the page title and both divider segments on the day title", () => {
            const rules = historyHeadingsCss({ showTitleIcon: true, showDayDivider: true });
            const pageIcon = rules.find((rule) => rule.startsWith(`${HISTORY_PAGE_TITLE}::before`));
            const dayLead = rules.find((rule) => rule.startsWith(`${HISTORY_DAY_TITLE}::before`));
            expect(pageIcon).toBeDefined();
            expect(pageIcon).toContain("mask-image");
            expect(dayLead).toBeDefined();
            expect(dayLead).toContain("flex: 0 0 2em !important");
            expect(dayLead).not.toContain("mask-image");
            expect(rules.some((rule) => rule.startsWith(`${HISTORY_DAY_TITLE}::after`))).toBe(true);
            expect(rules.join("\n")).not.toContain(`${HISTORY_PAGE_TITLE}::after`);
        });

        it("scopes every heading rule to the history browse page", () => {
            const rules = historyHeadingsCss({ showTitleIcon: true, showDayDivider: true });
            expect(rules.every((rule) => rule.startsWith(HISTORY_PAGE_SCOPE))).toBe(true);
        });

        it("applies in the native list layout without grid rules", () => {
            const rules = historyCss({
                layout: "list",
                columns: 4,
                showTitleIcon: true,
                showDayDivider: true,
            }).join("\n");
            expect(rules).toContain(HISTORY_PAGE_TITLE);
            expect(rules).toContain(`${HISTORY_DAY_TITLE}::after`);
            expect(rules).not.toContain("display: grid");
        });

        it("combines with the card grid", () => {
            const rules = historyCss({
                layout: "grid",
                columns: 4,
                showTitleIcon: true,
                showDayDivider: true,
            }).join("\n");
            expect(rules).toContain(HISTORY_PAGE_TITLE);
            expect(rules).toContain(`${HISTORY_DAY_TITLE}::after`);
            expect(rules).toContain("display: grid !important");
        });
    });

    describe("Shorts visibility", () => {
        it("emits no rules unless hideShorts is exactly true", () => {
            expect(historyShortsCss(undefined)).toEqual([]);
            expect(historyShortsCss(null)).toEqual([]);
            expect(historyShortsCss({})).toEqual([]);
            expect(historyShortsCss({ hideShorts: false })).toEqual([]);
        });

        it("hides the dedicated Shorts reel shelves via the href marker", () => {
            const rules = historyShortsCss({ hideShorts: true }).join("\n");
            expect(rules).toContain(HISTORY_SHORTS_SHELF);
            expect(rules).toContain('ytd-reel-shelf-renderer:has(a[href*="/shorts/"])');
            expect(rules).toContain("display: none !important");
        });

        it("hides standalone Shorts lockups outside a reel shelf", () => {
            const rules = historyShortsCss({ hideShorts: true }).join("\n");
            expect(rules).toContain("ytm-shorts-lockup-view-model-v2");
            expect(rules).toContain("ytm-shorts-lockup-view-model,");
            expect(rules).toContain("yt-lockup-view-model");
            expect(rules).toContain("ytd-video-renderer");
        });

        it("never nests :has() inside :has()", () => {
            expect(historyShortsCss({ hideShorts: true }).join("\n")).not.toContain(":has(:has(");
        });

        it("applies in the native list layout without grid rules", () => {
            const rules = historyCss({ layout: "list", columns: 4, hideShorts: true }).join("\n");
            expect(rules).toContain(HISTORY_SHORTS_SHELF);
            expect(rules).not.toContain("display: grid");
        });

        it("combines with the card grid", () => {
            const rules = historyCss({ layout: "grid", columns: 4, hideShorts: true }).join("\n");
            expect(rules).toContain(HISTORY_SHORTS_SHELF);
            expect(rules).toContain("display: grid !important");
        });
    });

    describe("Right-column visibility", () => {
        it("emits no rules unless hideSecondary is exactly true", () => {
            expect(historySecondaryCss(undefined)).toEqual([]);
            expect(historySecondaryCss(null)).toEqual([]);
            expect(historySecondaryCss({})).toEqual([]);
            expect(historySecondaryCss({ hideSecondary: false })).toEqual([]);
        });

        it("hides the history right rail", () => {
            const rules = historySecondaryCss({ hideSecondary: true }).join("\n");
            expect(rules).toContain(HISTORY_SECONDARY);
            expect(rules).toContain("ytd-two-column-browse-results-renderer #secondary");
            expect(rules).toContain("display: none !important");
        });

        it("collapses the two-column layout so the freed width is used", () => {
            const rules = historySecondaryCss({ hideSecondary: true }).join("\n");
            // * Hiding the rail is not enough: the host/#columns wrapper can keep the rail's
            //   fixed grid track, so both wrappers must leave their two-column layout.
            expect(rules).toContain(`${HISTORY_COLUMNS_HOST} { display: block !important; }`);
            expect(rules).toContain(`${HISTORY_COLUMNS_HOST} #columns { display: block !important`);
            expect(rules).toContain(
                `${HISTORY_COLUMNS_HOST} #columns { display: block !important; width: 100% !important; max-width: none !important; }`,
            );
        });

        it("lets the content column take the freed width", () => {
            const rules = historySecondaryCss({ hideSecondary: true }).join("\n");
            expect(rules).toContain(HISTORY_PRIMARY);
            expect(rules).toContain("width: 100% !important");
            expect(rules).toContain("max-width: none !important");
            expect(rules).toContain("grid-column: 1 / -1 !important");
        });

        it("scopes both rules to the history browse page", () => {
            const rules = historySecondaryCss({ hideSecondary: true }).join("\n");
            expect(rules.split("\n").every((rule) => rule.startsWith(HISTORY_PAGE_SCOPE))).toBe(true);
        });

        it("applies in the native list layout without grid rules", () => {
            const rules = historyCss({ layout: "list", columns: 4, hideSecondary: true }).join("\n");
            expect(rules).toContain(HISTORY_SECONDARY);
            expect(rules).not.toContain("display: grid");
        });

        it("combines with the card grid", () => {
            const rules = historyCss({ layout: "grid", columns: 4, hideSecondary: true }).join("\n");
            expect(rules).toContain(HISTORY_SECONDARY);
            expect(rules).toContain("display: grid !important");
        });
    });
});

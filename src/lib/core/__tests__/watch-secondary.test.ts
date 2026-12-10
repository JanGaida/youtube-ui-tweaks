import { describe, expect, it } from "vitest";
import { watchSecondaryFeature } from "../features/watch-secondary";
import type { PageCtx } from "../page";
import {
    DEFAULT_SETTINGS,
    WATCH_SECONDARY_EXTRAS_MODES,
    WATCH_SECONDARY_LAYOUT_MODES,
    type WatchSecondaryExtrasMode,
    type WatchSecondaryLayoutMode,
    type WatchSecondarySettings,
} from "../settings";

/**
 * Tests for the watch-secondary feature — CSS generation for the watch page's right-hand
 * column (`ytd-watch-flexy #secondary`): `dynamic` is YouTube-native, `vertical`/`tabs`
 * stack and apply the item limit, and `horizontal` applies the absolute width with a real
 * CSS unit. Width `0` hides the column only in `horizontal`.
 */
describe("watch-secondary feature", () => {
    const ctx: PageCtx = { page: "watch", locale: "de", settings: DEFAULT_SETTINGS };

    const slice = (
        width: number,
        widthUnit: WatchSecondarySettings["widthUnit"] = "px",
        enabled = true,
        layoutMode: WatchSecondaryLayoutMode = "dynamic",
        enforce = false,
        extraWidth = 0,
        extraWidthUnit: WatchSecondarySettings["extraWidthUnit"] = "px",
    ): WatchSecondarySettings => ({
        enabled,
        layoutMode,
        width,
        widthUnit,
        itemCount: 9,
        itemCountMode: "static",
        itemBaseWidth: 1920,
        extrasMode: "above",
        enforce,
        extraWidth,
        extraWidthUnit,
    });

    const css = (s: WatchSecondarySettings): string[] => watchSecondaryFeature.pages.watch!.css!(s, ctx);

    const variableRule = (size: string): string =>
        `ytd-watch-flexy { --ytd-watch-flexy-sidebar-width: ${size} !important; }`;

    const secondaryRule = (size: string): string =>
        `ytd-watch-flexy #secondary { width: ${size} !important; min-width: ${size} !important; max-width: ${size} !important; }`;

    const hideRule = `ytd-watch-flexy #secondary { display: none !important; }`;

    const singleColumnRules = [
        `ytd-watch-flexy:not([is-single-column]) #columns { display: flex !important; flex-direction: column !important; align-items: stretch !important; min-width: 0 !important; }`,
        `ytd-watch-flexy:not([is-single-column]) #primary { flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; max-width: none !important; padding-right: 0 !important; }`,
        `ytd-watch-flexy:not([is-single-column]) #secondary { display: none !important; }`,
    ];

    const twoColumnRules = [
        `ytd-watch-flexy:not([is-single-column]) #columns { display: flex !important; flex-direction: row !important; min-width: 0 !important; }`,
        `ytd-watch-flexy:not([is-single-column]) #secondary { display: block !important; }`,
        `ytd-watch-flexy:not([is-single-column]) #primary { min-width: 0 !important; }`,
    ];

    const verticalSplitSelector = `ytd-watch-flexy:not([is-single-column]) [data-yt-tweaks-secondary-split]`;
    const verticalSplitRules = [
        `${verticalSplitSelector} { display: grid !important; grid-template-columns: minmax(0, 1fr) minmax(300px, var(--ytd-watch-flexy-sidebar-width, 402px)) !important; column-gap: var(--ytd-watch-flexy-horizontal-page-margin, 24px) !important; align-items: start !important; }`,
        `${verticalSplitSelector} > * { grid-column: 1 / -1 !important; }`,
        `${verticalSplitSelector} > [data-yt-tweaks-secondary-split-meta] { grid-column: 1 !important; min-width: 0 !important; }`,
        `${verticalSplitSelector} > [data-yt-tweaks-secondary-split-playlist] { grid-column: 2 !important; min-width: 0 !important; }`,
    ];

    const horizontalSelector = `ytd-watch-flexy[data-yt-tweaks-secondary="horizontal"]`;
    const modernLayoutRules = [
        `${horizontalSelector} #secondary-split-scroll-spacer { display: none !important; }`,
        `${horizontalSelector} #columns::after { width: 0 !important; display: none !important; }`,
        `${horizontalSelector} { --ytd-watch-flexy-fixed-side-menu-width: 0px !important; }`,
        `${horizontalSelector} #secondary { position: relative !important; inset: auto !important; flex: 0 0 auto !important; height: auto !important; max-height: none !important; overflow: visible !important; visibility: visible !important; opacity: 1 !important; }`,
        `${horizontalSelector} #secondary-inner { position: static !important; transform: none !important; height: auto !important; overflow: visible !important; visibility: visible !important; opacity: 1 !important; }`,
        `${horizontalSelector} .ytSideRailViewModelHost { display: none !important; }`,
    ];

    const LIMIT_HIDE_RULE = `ytd-watch-flexy:not([is-single-column]) #related ytd-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related yt-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related #continuations, ytd-watch-flexy:not([is-single-column]) #related ~ ytd-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related ~ yt-continuation-item-renderer, ytd-watch-flexy:not([is-single-column]) #related ~ #continuations, [data-yt-tweaks-secondary-native-more] { display: none !important; }`;

    /** Asserts the trailing item-limit block (continuation hide + injected button styles). */
    const expectLimitRules = (rules: string[]): void => {
        expect(rules).toHaveLength(6);
        expect(rules[0]).toBe(LIMIT_HIDE_RULE);
        expect(rules[1]).toContain(".yt-tweaks-secondary-more {");
        expect(rules[1]).toContain("width: 100%");
        expect(rules[1]).toContain("--yt-spec-call-to-action");
        expect(rules[2]).toContain(".yt-tweaks-secondary-more:hover");
        expect(rules[3]).toContain(".yt-tweaks-secondary-more:active");
        expect(rules[4]).toContain(".yt-tweaks-secondary-more[hidden]");
        expect(rules[5]).toContain("@media (pointer: coarse)");
        expect(rules[5]).toContain("min-height: 44px");
    };

    it("hides the column for width 0 only in horizontal", () => {
        expect(css(slice(0))).toEqual([]);
        expect(css(slice(0, "vw"))).toEqual([]);
        expect(css(slice(0, "px", true, "horizontal"))).toEqual([hideRule]);
    });

    it("emits nothing beyond the explicit gutters in dynamic", () => {
        expect(css(slice(402))).toEqual([]);
        expect(css(slice(0))).toEqual([]);
        expect(css(slice(402, "px", true, "dynamic", false, 100))).toEqual([]);
    });

    it("emits no CSS when the feature is disabled", () => {
        expect(css(slice(402, "px", false))).toEqual([]);
        expect(css(slice(402, "px", false, "vertical"))).toEqual([]);
        expect(css(slice(402, "px", false, "horizontal"))).toEqual([]);
        expect(css(slice(402, "px", false, "tabs"))).toEqual([]);
    });

    it("emits the variable + explicit override in the stored unit", () => {
        for (const [width, unit, size] of [
            [402, "px", "402px"],
            [40.2, "rem", "40.2rem"],
            [20.9375, "vw", "20.9375vw"],
        ] as const) {
            const rules = css(slice(width, unit, true, "horizontal"));
            expect(rules.slice(0, 2)).toEqual([variableRule(size), secondaryRule(size)]);
            expect(rules.slice(2, 2 + twoColumnRules.length)).toEqual(twoColumnRules);
            expect(rules.slice(2 + twoColumnRules.length)).toEqual(modernLayoutRules);
        }
    });

    it("has no upper limit", () => {
        const large = css(slice(5000, "px", true, "horizontal"));
        expect(large.slice(0, 2)).toEqual([variableRule("5000px"), secondaryRule("5000px")]);
        const wide = css(slice(200, "vw", true, "horizontal"));
        expect(wide.slice(0, 2)).toEqual([variableRule("200vw"), secondaryRule("200vw")]);
    });

    it("rounds float garbage to at most four decimals", () => {
        expect(css(slice(40.20000000000001, "rem", true, "horizontal")).slice(0, 2)).toEqual([
            variableRule("40.2rem"),
            secondaryRule("40.2rem"),
        ]);
        expect(css(slice(1 / 3, "vw", true, "horizontal")).slice(0, 2)).toEqual([
            variableRule("0.3333vw"),
            secondaryRule("0.3333vw"),
        ]);
    });

    it("falls back to px for an unknown stored unit", () => {
        const s = {
            enabled: true,
            layoutMode: "horizontal",
            width: 640,
            widthUnit: "em",
        } as unknown as WatchSecondarySettings;
        expect(css(s).slice(0, 2)).toEqual([variableRule("640px"), secondaryRule("640px")]);
    });

    it("emits no CSS for negative or non-finite widths", () => {
        expect(css(slice(-1, "px", true, "horizontal"))).toEqual([]);
        expect(css(slice(Number.NaN, "px", true, "horizontal"))).toEqual([]);
        expect(
            css({
                enabled: true,
                layoutMode: "horizontal",
                width: "402",
                widthUnit: "px",
            } as unknown as WatchSecondarySettings),
        ).toEqual([]);
    });

    describe("side gutters", () => {
        const nativeFlexy = "var(--ytd-watch-flexy-horizontal-page-margin)";
        const nativeGrid = "var(--ytd-watch-grid-horizontal-page-margins)";
        const nativeSideRules = [
            `ytd-watch-flexy #primary { margin-left: ${nativeFlexy} !important; }`,
            `ytd-watch-flexy #secondary { padding-right: ${nativeFlexy} !important; }`,
            `ytd-watch-flexy[is-single-column] #primary { padding-right: ${nativeFlexy} !important; }`,
            `ytd-watch-grid #primary { margin-left: ${nativeGrid} !important; }`,
            `ytd-watch-grid #secondary { margin-right: ${nativeGrid} !important; }`,
            `ytd-watch-grid:not([is-two-columns_]) #primary { margin-right: ${nativeGrid} !important; }`,
        ];

        it("emits no side rules when enforce is off", () => {
            const text = css(slice(402, "px", true, "dynamic", false, 100)).join("\n");
            expect(text).not.toContain("max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen)");
            expect(text).not.toContain("horizontal-page-margin) -");
            expect(text).not.toContain("html body");
        });

        it("keeps the native gutter and skips the cap when extraWidth is 0", () => {
            const rules = css(slice(402, "px", true, "dynamic", true));
            expect(rules.slice(-nativeSideRules.length)).toEqual(nativeSideRules);
            const text = rules.join("\n");
            expect(text).not.toContain("max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen)");
        });

        it("adds extraWidth to the cap and shrinks both gutters by half", () => {
            const rules = css(slice(402, "px", true, "dynamic", true, 100, "px"));
            const text = rules.join("\n");
            expect(text).toContain(
                "ytd-watch-flexy #columns { max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen) + var(--ytd-watch-flexy-sidebar-width) + var(--ytd-watch-flexy-horizontal-page-margin) * 3 + 100px) !important; }",
            );
            expect(text).toContain(
                "ytd-watch-grid #columns, ytd-watch-grid #fixed-columns-secondary { max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen) + var(--ytd-watch-flexy-sidebar-width) + var(--ytd-watch-grid-horizontal-page-margins) * 3 + 100px) !important; }",
            );
            expect(text).toContain(
                "ytd-watch-flexy #primary { margin-left: max(0px, calc(var(--ytd-watch-flexy-horizontal-page-margin) - 100px / 2)) !important; }",
            );
            expect(text).toContain(
                "ytd-watch-flexy #secondary { padding-right: max(0px, calc(var(--ytd-watch-flexy-horizontal-page-margin) - 100px / 2)) !important; }",
            );
        });

        it("emits the stored unit and clamps the gutter at 0", () => {
            const text = css(slice(402, "px", true, "dynamic", true, 2, "rem")).join("\n");
            expect(text).toContain("+ 2rem) !important;");
            expect(text).toContain(
                "max(0px, calc(var(--ytd-watch-flexy-horizontal-page-margin) - 2rem / 2)) !important;",
            );
            const wide = css(slice(402, "px", true, "dynamic", true, 5, "vw")).join("\n");
            expect(wide).toContain("+ 5vw) !important;");
            expect(wide).toContain("max(0px, calc(var(--ytd-watch-flexy-horizontal-page-margin) - 5vw / 2))");
        });

        it("pins both sides in the stacked/tab layouts", () => {
            for (const layoutMode of ["vertical", "tabs"] as const) {
                const text = css(slice(402, "px", true, layoutMode, true)).join("\n");
                expect(text).toContain(
                    "ytd-watch-flexy #primary { margin-left: var(--ytd-watch-flexy-horizontal-page-margin) !important; margin-right: var(--ytd-watch-flexy-horizontal-page-margin) !important; padding-right: 0 !important; }",
                );
            }
        });

        it("never touches the theater player", () => {
            const text = css(slice(402, "px", true, "dynamic", true, 100)).join("\n");
            expect(text).not.toContain("#full-bleed-container");
            expect(text).not.toContain("#player ");
            expect(text).not.toContain("ytd-player");
        });

        it("uses the native gutter by default", () => {
            const text = css(DEFAULT_SETTINGS.watchSecondary).join("\n");
            expect(text).toContain("margin-left: var(--ytd-watch-flexy-horizontal-page-margin) !important;");
            expect(text).not.toContain("max-width: calc(var(--ytd-watch-flexy-max-player-width-wide-screen)");
        });

        it("insets the embed player body only while enforced", () => {
            const embed = watchSecondaryFeature.pages.embed!.css!;
            expect(embed(slice(402, "px", true, "dynamic", false, 100), ctx)).toEqual([]);
            expect(embed(slice(402, "px", true, "dynamic", true), ctx)).toEqual([
                "html body { box-sizing: border-box !important; padding-inline: 24px !important; }",
            ]);
            expect(embed(slice(402, "px", true, "dynamic", true, 100), ctx)).toEqual([
                "html body { box-sizing: border-box !important; padding-inline: max(0px, calc(24px - 100px / 2)) !important; }",
            ]);
        });
    });

    describe("vertical mode", () => {
        it("pins the single-column arrangement and ignores the width", () => {
            for (const [width, unit] of [
                [402, "px"],
                [40.2, "rem"],
                [5000, "vw"],
            ] as const) {
                const rules = css(slice(width, unit, true, "vertical"));
                expect(rules.slice(0, 3)).toEqual(singleColumnRules);
                expect(rules.slice(3, 7)).toEqual(verticalSplitRules);
                expectLimitRules(rules.slice(7));
            }
        });

        it("ignores width 0 (a full-width column has no width to set)", () => {
            const rules = css(slice(0, "px", true, "vertical"));
            expect(rules.slice(0, 3)).toEqual(singleColumnRules);
            expect(rules.slice(3, 7)).toEqual(verticalSplitRules);
            expectLimitRules(rules.slice(7));
        });

        it("never assigns the sidebar variable or a fixed column width", () => {
            const rules = css(slice(402, "px", true, "vertical")).join("\n");
            expect(rules).not.toContain("--ytd-watch-flexy-sidebar-width: 402px");
            expect(rules).not.toContain("width: 402px");
            // * The split column follows the native variable; it must not override it.
            expect(rules).toContain("var(--ytd-watch-flexy-sidebar-width, 402px)");
        });

        it("scopes the playlist split to the two-column state", () => {
            for (const rule of verticalSplitRules) {
                expect(rule).toContain(":not([is-single-column])");
            }
        });

        it("keeps the playlist split out of dynamic, horizontal and tabs", () => {
            for (const layoutMode of ["dynamic", "horizontal", "tabs"] as const) {
                const text = css(slice(402, "px", true, layoutMode)).join("\n");
                expect(text).not.toContain("data-yt-tweaks-secondary-split");
            }
        });
    });

    describe("horizontal mode", () => {
        it("keeps the width rules and pins the two-column arrangement", () => {
            expect(css(slice(402, "px", true, "horizontal"))).toEqual([
                variableRule("402px"),
                secondaryRule("402px"),
                ...twoColumnRules,
                ...modernLayoutRules,
            ]);
            expect(css(slice(20.9375, "vw", true, "horizontal"))).toEqual([
                variableRule("20.9375vw"),
                secondaryRule("20.9375vw"),
                ...twoColumnRules,
                ...modernLayoutRules,
            ]);
        });

        it("neutralizes the modern split-scroll/fixed-panel state", () => {
            const rules = css(slice(402, "px", true, "horizontal"));
            expect(rules.slice(-modernLayoutRules.length)).toEqual(modernLayoutRules);
            const text = rules.join("\n");
            expect(text).toContain("#secondary-split-scroll-spacer");
            expect(text).toContain("--ytd-watch-flexy-fixed-side-menu-width: 0px");
            expect(text).toContain("#columns::after");
            expect(text).toContain(".ytSideRailViewModelHost");
        });

        it("leaves YouTube's continuation and the item limit untouched", () => {
            const rules = css(slice(402, "px", true, "horizontal")).join("\n");
            expect(rules).not.toContain("yt-tweaks-secondary-more");
            expect(rules).not.toContain("ytd-continuation-item-renderer");
        });

        it("keeps the modern-layout reset out of dynamic, vertical and tabs", () => {
            for (const layoutMode of ["dynamic", "vertical", "tabs"] as const) {
                const text = css(slice(402, "px", true, layoutMode)).join("\n");
                expect(text).not.toContain("secondary-split-scroll-spacer");
                expect(text).not.toContain("--ytd-watch-flexy-fixed-side-menu-width");
                expect(text).not.toContain("#columns::after");
            }
        });
    });

    describe("tabs mode", () => {
        it("stacks the page and emits the tab host + item-limit rules", () => {
            const rules = css(slice(402, "px", true, "tabs"));
            expect(rules.slice(0, 3)).toEqual(singleColumnRules);
            expectLimitRules(rules.slice(3, 9));
            const tabRules = rules.slice(9);
            expect(tabRules.length).toBeGreaterThanOrEqual(18);
            const text = tabRules.join("\n");
            expect(text).toContain(".yt-tweaks-watch-tabs {");
            expect(text).toContain("--yt-tweaks-tabs-index");
            expect(text).toContain("isolation: isolate");
            expect(text).toContain(".yt-tweaks-watch-tabs-viewport");
            expect(text).toContain(".yt-tweaks-watch-tabs-track");
            expect(text).toContain("translate3d");
            expect(text).toContain("260ms cubic-bezier(0.2, 0, 0, 1)");
            expect(text).toContain("prefers-reduced-motion");
            expect(text).toContain(".yt-tweaks-watch-tabs > .yt-tweaks-watch-tabs-rail");
            expect(text).toContain("position: absolute !important");
            expect(text).toContain("pointer-events: auto !important");
            expect(text).toContain("--yt-tweaks-tabs-rail-dir");
            expect(text).toContain("::after");
            expect(text).toContain("yt-tweaks-watch-extras");
            expect(text).toContain("@media (pointer: coarse)");
            expect(text).toContain("--yt-tweaks-tabs-rail: clamp(44px, 5vw, 64px)");
            expect(text).toContain("touch-action: manipulation");
        });

        it("ignores the stored width (including 0) and the sidebar variable", () => {
            for (const width of [0, 402, 5000]) {
                const rules = css(slice(width, "px", true, "tabs")).join("\n");
                expect(rules).not.toContain("--ytd-watch-flexy-sidebar-width");
                expect(rules).not.toContain(`width: ${width}px`);
            }
        });

        it("keeps the extras setting out of the CSS contract", () => {
            const above = css(slice(402, "px", true, "tabs"));
            const tab = css({ ...slice(402, "px", true, "tabs"), extrasMode: "tab" });
            expect(tab).toEqual(above);
        });
    });

    it("treats an unknown layout mode as native (dynamic)", () => {
        const s = { ...slice(402), layoutMode: "diagonal" as WatchSecondaryLayoutMode };
        expect(css(s)).toEqual([]);
    });

    it("runs on the watch page and the embed page", () => {
        expect(Object.keys(watchSecondaryFeature.pages)).toEqual(["watch", "embed"]);
    });

    it("declares the expected liveApplyKeys", () => {
        expect(watchSecondaryFeature.liveApplyKeys).toEqual([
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
        ]);
    });

    it("accepts 0, every unit, every mode and a very large width", () => {
        for (const width of [0, 1, 402, 5000]) {
            for (const widthUnit of ["px", "rem", "vw"] as const) {
                for (const layoutMode of WATCH_SECONDARY_LAYOUT_MODES) {
                    expect(
                        watchSecondaryFeature.validate!(slice(width, widthUnit, true, layoutMode)),
                        `${width}${widthUnit}/${layoutMode}`,
                    ).toEqual([]);
                }
            }
        }
    });

    it("rejects unknown layout modes", () => {
        const errors = watchSecondaryFeature.validate!(slice(402, "px", true, "diagonal" as WatchSecondaryLayoutMode));
        expect(errors).toHaveLength(1);
        expect(errors[0].path).toBe("watchSecondary.layoutMode");
    });

    it("rejects negative/non-finite widths and unknown units", () => {
        for (const width of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
            const errors = watchSecondaryFeature.validate!(slice(width));
            expect(errors).toHaveLength(1);
            expect(errors[0].path).toBe("watchSecondary.width");
        }
        const errors = watchSecondaryFeature.validate!({ ...slice(402), widthUnit: "em" as never });
        expect(errors).toHaveLength(1);
        expect(errors[0].path).toBe("watchSecondary.widthUnit");
    });

    it("rejects a non-boolean enforce flag and invalid extra widths", () => {
        const enforceErrors = watchSecondaryFeature.validate!({ ...slice(402), enforce: "yes" as never });
        expect(enforceErrors).toHaveLength(1);
        expect(enforceErrors[0].path).toBe("watchSecondary.enforce");

        for (const extraWidth of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
            const errors = watchSecondaryFeature.validate!({ ...slice(402), extraWidth });
            expect(errors).toHaveLength(1);
            expect(errors[0].path).toBe("watchSecondary.extraWidth");
        }

        const unitErrors = watchSecondaryFeature.validate!({
            ...slice(402),
            extraWidthUnit: "em" as never,
        });
        expect(unitErrors).toHaveLength(1);
        expect(unitErrors[0].path).toBe("watchSecondary.extraWidthUnit");
    });

    it("accepts every extra-width unit and enforces nothing when off", () => {
        for (const extraWidthUnit of ["px", "rem", "vw"] as const) {
            expect(
                watchSecondaryFeature.validate!({ ...slice(402), enforce: true, extraWidth: 24, extraWidthUnit }),
            ).toEqual([]);
        }
        expect(watchSecondaryFeature.validate!({ ...slice(402), enforce: false, extraWidth: 0 })).toEqual([]);
    });

    it("validates the item count, its mode and the reference width", () => {
        for (const itemCount of [1, 9, 10]) {
            expect(watchSecondaryFeature.validate!({ ...slice(402), itemCount })).toEqual([]);
        }
        for (const itemCount of [0, 11, 1.5, Number.NaN]) {
            const errors = watchSecondaryFeature.validate!({ ...slice(402), itemCount });
            expect(errors).toHaveLength(1);
            expect(errors[0].path).toBe("watchSecondary.itemCount");
        }
        for (const itemCountMode of ["static", "dynamic"] as const) {
            expect(watchSecondaryFeature.validate!({ ...slice(402), itemCountMode })).toEqual([]);
        }
        const modeErrors = watchSecondaryFeature.validate!({ ...slice(402), itemCountMode: "auto" as never });
        expect(modeErrors).toHaveLength(1);
        expect(modeErrors[0].path).toBe("watchSecondary.itemCountMode");

        const refErrors = watchSecondaryFeature.validate!({ ...slice(402), itemBaseWidth: 0 });
        expect(refErrors).toHaveLength(1);
        expect(refErrors[0].path).toBe("watchSecondary.itemBaseWidth");
    });

    it("accepts both extras modes and rejects unknown placement values", () => {
        for (const extrasMode of WATCH_SECONDARY_EXTRAS_MODES) {
            expect(watchSecondaryFeature.validate!(slice(402, "px", true, "tabs"))).toEqual([]);
            expect(watchSecondaryFeature.validate!({ ...slice(402), extrasMode })).toEqual([]);
        }
        const errors = watchSecondaryFeature.validate!({
            ...slice(402),
            extrasMode: "below" as WatchSecondaryExtrasMode,
        });
        expect(errors).toHaveLength(1);
        expect(errors[0].path).toBe("watchSecondary.extrasMode");
    });

    it("rejects a non-boolean enabled flag", () => {
        const errors = watchSecondaryFeature.validate!({ ...slice(402), enabled: "yes" as never });
        expect(errors).toHaveLength(1);
        expect(errors[0].path).toBe("watchSecondary.enabled");
    });
});

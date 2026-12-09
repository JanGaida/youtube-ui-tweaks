// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import {
    startpageGridFeature,
    resolveDynamicColumns,
    dynamicColumnRanges,
    MAX_BASE_WIDTH,
    MIN_BASE_WIDTH,
} from "../features/startpage-grid";
import { DEFAULT_SETTINGS, type StartpageSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the startpage-grid feature: validator + CSS builder (pure logic) and the
 * inline JS run pass (jsdom).
 *
 * Validates `customColumns` integer-range enforcement, the dynamic-mode stairs
 * (`resolveDynamicColumns` + `dynamicColumnRanges`) and the CSS rule generation for each
 * preset (`default` / `"1"`–`"10"` / `custom`) in both column modes.
 * * File-level jsdom environment (documented position): the run tests need
 *   querySelector/style.setProperty; the pure-logic tests don't mind jsdom.
 */
const dummyCtx: PageCtx = { page: "home", locale: "de", settings: DEFAULT_SETTINGS };

function cloneStartpage(): StartpageSettings {
    return structuredClone(DEFAULT_SETTINGS.startpage) as StartpageSettings;
}

/** Stubs the jsdom viewport width for the dynamic mapping. */
function setViewport(width: number): void {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

function ctxFor(s: StartpageSettings): PageCtx {
    return { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
}

afterEach(() => {
    // * Deactivate the module-level resize sync between tests.
    startpageGridFeature.pages.home!.restore!();
    vi.useRealTimers();
});

describe("startpage-grid validate", () => {
    it("accepts default settings (preset=default, customColumns=3)", () => {
        const errors = startpageGridFeature.validate!(cloneStartpage());
        expect(errors).toEqual([]);
    });

    it("accepts customColumns within [1,10] when preset=custom", () => {
        const s = cloneStartpage();
        s.columnsPreset = "custom";
        s.customColumns = 7;
        expect(startpageGridFeature.validate!(s)).toEqual([]);
    });

    it("rejects customColumns below 1 when preset=custom", () => {
        const s = cloneStartpage();
        s.columnsPreset = "custom";
        s.customColumns = 0;
        const errors = startpageGridFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("startpage.customColumns");
    });

    it("rejects customColumns above 10 when preset=custom", () => {
        const s = cloneStartpage();
        s.columnsPreset = "custom";
        s.customColumns = 99;
        const errors = startpageGridFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("startpage.customColumns");
    });

    it("rejects non-integer customColumns when preset=custom", () => {
        const s = cloneStartpage();
        s.columnsPreset = "custom";
        s.customColumns = 3.5;
        const errors = startpageGridFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("startpage.customColumns");
    });

    it("does NOT flag customColumns out of range when preset is not custom", () => {
        const s = cloneStartpage();
        s.columnsPreset = "2";
        s.customColumns = 999;
        expect(startpageGridFeature.validate!(s)).toEqual([]);
    });
});

describe("startpage-grid CSS", () => {
    const findGridVarRule = (css: string[]): string | undefined =>
        css.find((r) => r.includes("--ytd-rich-grid-items-per-row"));
    const findSkeletonRule = (css: string[]): string | undefined =>
        css.find((r) => r.includes("#home-container-media"));

    it("emits no rules when disabled", () => {
        const s = cloneStartpage();
        s.enabled = false;
        s.columnsPreset = "4";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css).toEqual([]);
    });

    it("emits no rules for default preset (YT-native)", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "default";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css).toEqual([]);
    });

    it("emits grid-var + skeleton rules for preset 2", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "2";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 2");
        expect(findSkeletonRule(css)).toContain("repeat(2, minmax(0, 1fr))");
    });

    it("emits grid-var + skeleton rules for preset 4", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 4");
        expect(findSkeletonRule(css)).toContain("repeat(4, minmax(0, 1fr))");
    });

    it("emits grid-var + skeleton rules for preset 5", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "5";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 5");
    });

    it("emits grid-var for the lower boundary preset 1", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "1";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 1");
        expect(findSkeletonRule(css)).toContain("repeat(1, minmax(0, 1fr))");
    });

    it("emits grid-var for the upper boundary preset 10", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "10";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 10");
        expect(findSkeletonRule(css)).toContain("repeat(10, minmax(0, 1fr))");
    });

    it("uses customColumns when preset=custom", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "custom";
        s.customColumns = 7;
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 7");
        expect(findSkeletonRule(css)).toContain("repeat(7, minmax(0, 1fr))");
    });

    it("clamps customColumns below 1 to 1 in the CSS", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "custom";
        s.customColumns = -5;
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 1");
    });

    it("clamps customColumns above 10 to 10 in the CSS", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "custom";
        s.customColumns = 42;
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(findGridVarRule(css)).toContain("--ytd-rich-grid-items-per-row: 10");
    });

    it("emits CSS on subscriptions and channel pages (same as home)", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        const subCss = startpageGridFeature.pages.subscriptions!.css!(s, dummyCtx);
        const chanCss = startpageGridFeature.pages.channel!.css!(s, dummyCtx);
        expect(findGridVarRule(subCss)).toBeDefined();
        expect(findGridVarRule(chanCss)).toBeDefined();
    });

    it("emits skeleton-card width-override rule", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "2";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css.find((r) => r.includes(".rich-grid-media-skeleton"))).toBeDefined();
    });

    it("emits NO centering rules (fixHeightByColumns removed)", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css.find((r) => r.includes("justify-content"))).toBeUndefined();
    });
});

describe("startpage-grid run (inline JS)", () => {
    it("sets the grid variable inline on ytd-rich-grid-renderer when enabled + non-default", () => {
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        const ctx: PageCtx = { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
        startpageGridFeature.pages.home!.run!(ctx);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("4");
        expect(el.getAttribute("data-yt-tweaks-grid-columns")).toBe("4");
    });

    it("uses customColumns when preset=custom", () => {
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "custom";
        s.customColumns = 7;
        const ctx: PageCtx = { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
        startpageGridFeature.pages.home!.run!(ctx);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("7");
    });

    it("clamps customColumns to [1,10] in the inline run", () => {
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "custom";
        s.customColumns = 42;
        const ctx: PageCtx = { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
        startpageGridFeature.pages.home!.run!(ctx);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("10");
    });

    it("restore clears the inline variable and marker", () => {
        document.body.innerHTML = '<ytd-rich-grid-renderer data-yt-tweaks-grid-columns="4"></ytd-rich-grid-renderer>';
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        el.style.setProperty("--ytd-rich-grid-items-per-row", "4");
        startpageGridFeature.pages.home!.restore!();
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("");
        expect(el.hasAttribute("data-yt-tweaks-grid-columns")).toBe(false);
    });

    it("run restores (clears) when disabled or default preset", () => {
        document.body.innerHTML = '<ytd-rich-grid-renderer data-yt-tweaks-grid-columns="3"></ytd-rich-grid-renderer>';
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        el.style.setProperty("--ytd-rich-grid-items-per-row", "3");
        const s = cloneStartpage();
        s.enabled = false;
        const ctx: PageCtx = { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
        startpageGridFeature.pages.home!.run!(ctx);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("");
        expect(el.hasAttribute("data-yt-tweaks-grid-columns")).toBe(false);
    });

    it("run sets NO inline item widths (fixHeightByColumns removed)", () => {
        document.body.innerHTML =
            "<ytd-rich-grid-renderer><ytd-rich-item-renderer></ytd-rich-item-renderer></ytd-rich-grid-renderer>";
        const grid = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        const item = grid.querySelector<HTMLElement>("ytd-rich-item-renderer")!;
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        const ctx: PageCtx = { page: "home", locale: "de", settings: { ...DEFAULT_SETTINGS, startpage: s } };
        startpageGridFeature.pages.home!.run!(ctx);
        expect(item.style.width).toBe("");
        expect(item.hasAttribute("data-yt-tweaks-fix-height")).toBe(false);
        expect(grid.hasAttribute("data-yt-tweaks-fix-height")).toBe(false);
    });
});

describe("startpage-grid dynamic mapping (resolveDynamicColumns)", () => {
    it("follows the 8-column @ 1920px stairs", () => {
        const cases: [number, number][] = [
            [1920, 8],
            [1800, 8],
            [1799, 7],
            [1560, 7],
            [1559, 6],
            [1320, 6],
            [1080, 5],
            [840, 4],
            [600, 3],
            [360, 2],
            [359, 1],
            [320, 1],
        ];
        for (const [width, expected] of cases) {
            expect(resolveDynamicColumns(8, 1920, width), `width ${width}`).toBe(expected);
        }
    });

    it("never exceeds the base count and never drops below 1", () => {
        expect(resolveDynamicColumns(8, 1920, 5000)).toBe(8);
        expect(resolveDynamicColumns(8, 1920, 10)).toBe(1);
        expect(resolveDynamicColumns(1, 1920, 500)).toBe(1);
        expect(resolveDynamicColumns(10, 1920, 960)).toBe(5);
    });

    it("falls back to the base count for unusable inputs", () => {
        expect(resolveDynamicColumns(8, 0, 1000)).toBe(8);
        expect(resolveDynamicColumns(8, Number.NaN, 1000)).toBe(8);
        expect(resolveDynamicColumns(8, 1920, 0)).toBe(8);
        expect(resolveDynamicColumns(8, 1920, Number.NaN)).toBe(8);
    });
});

describe("startpage-grid dynamic ranges (dynamicColumnRanges)", () => {
    it("returns ascending, gap-free, contiguous stairs", () => {
        const ranges = dynamicColumnRanges(8, 1920);
        expect(ranges.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(ranges[0].min).toBeUndefined();
        expect(ranges[ranges.length - 1].max).toBeUndefined();
        for (let i = 1; i < ranges.length; i++) {
            expect(ranges[i].min! - ranges[i - 1].max!).toBe(1);
        }
    });

    it("matches resolveDynamicColumns at every probed width (rounding boundary guard)", () => {
        for (const base of [3, 8, 10]) {
            const ranges = dynamicColumnRanges(base, 1920);
            for (let width = 320; width <= 2560; width += 10) {
                const matching = ranges.filter(
                    (r) => (r.min === undefined || width >= r.min) && (r.max === undefined || width <= r.max),
                );
                expect(matching, `base ${base} width ${width}`).toHaveLength(1);
                expect(matching[0].n, `base ${base} width ${width}`).toBe(resolveDynamicColumns(base, 1920, width));
            }
        }
    });

    it("returns a single boundless stair when the base is 1", () => {
        expect(dynamicColumnRanges(1, 1920)).toEqual([{ min: undefined, max: undefined, n: 1 }]);
    });
});

describe("startpage-grid CSS (dynamic mode)", () => {
    const dynamicSlice = (): StartpageSettings => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "8";
        s.columnMode = "dynamic";
        s.baseWidth = 1920;
        return s;
    };

    it("emits one @media range per stair for grid var + skeleton and NO unqualified grid var", () => {
        const css = startpageGridFeature.pages.home!.css!(dynamicSlice(), dummyCtx);
        const mediaRules = css.filter((rule) => rule.includes("@media"));
        expect(mediaRules).toHaveLength(8 * 2);
        expect(css.some((rule) => rule.includes("--ytd-rich-grid-items-per-row") && !rule.includes("@media"))).toBe(
            false,
        );
        expect(css).toEqual(
            expect.arrayContaining([
                expect.stringContaining("@media (max-width: 359px)"),
                expect.stringContaining("@media (min-width: 1800px)"),
                expect.stringContaining("repeat(8, minmax(0, 1fr))"),
            ]),
        );
    });

    it("keeps the skeleton item rule outside the media blocks", () => {
        const css = startpageGridFeature.pages.home!.css!(dynamicSlice(), dummyCtx);
        const skeletonItem = css.filter((rule) => rule.includes(".rich-grid-media-skeleton"));
        expect(skeletonItem).toHaveLength(1);
        expect(skeletonItem[0]).not.toContain("@media");
    });

    it("emits plain rules (no @media) for a single-stair base of 1", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "1";
        s.columnMode = "dynamic";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css.some((rule) => rule.includes("@media"))).toBe(false);
        expect(css.find((rule) => rule.includes("--ytd-rich-grid-items-per-row"))).toContain(
            "--ytd-rich-grid-items-per-row: 1",
        );
    });

    it("emits the static single-count rules when mode is static", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "8";
        s.columnMode = "static";
        const css = startpageGridFeature.pages.home!.css!(s, dummyCtx);
        expect(css.some((rule) => rule.includes("@media"))).toBe(false);
        expect(css.find((rule) => rule.includes("--ytd-rich-grid-items-per-row"))).toContain(
            "--ytd-rich-grid-items-per-row: 8",
        );
    });

    it("emits no rules for the default preset in dynamic mode (YT-native)", () => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "default";
        s.columnMode = "dynamic";
        expect(startpageGridFeature.pages.home!.css!(s, dummyCtx)).toEqual([]);
    });
});

describe("startpage-grid run (dynamic mode)", () => {
    const dynamicSlice = (): StartpageSettings => {
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "8";
        s.columnMode = "dynamic";
        s.baseWidth = 1920;
        return s;
    };

    it("applies the viewport-scaled count inline", () => {
        setViewport(1080);
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        startpageGridFeature.pages.home!.run!(ctxFor(dynamicSlice()));
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("5");
        expect(el.getAttribute("data-yt-tweaks-grid-columns")).toBe("5");
    });

    it("re-applies the count after a debounced resize", () => {
        vi.useFakeTimers();
        setViewport(1920);
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        startpageGridFeature.pages.home!.run!(ctxFor(dynamicSlice()));
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("8");

        setViewport(1400);
        window.dispatchEvent(new Event("resize"));
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row"), "debounced").toBe("8");

        vi.advanceTimersByTime(200);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("6");
    });

    it("stops re-applying after restore (kill-switch safety)", () => {
        vi.useFakeTimers();
        setViewport(1920);
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        startpageGridFeature.pages.home!.run!(ctxFor(dynamicSlice()));
        startpageGridFeature.pages.home!.restore!();

        setViewport(600);
        window.dispatchEvent(new Event("resize"));
        vi.advanceTimersByTime(200);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("");
        expect(el.hasAttribute("data-yt-tweaks-grid-columns")).toBe(false);
    });

    it("keeps the fixed count on resize in static mode", () => {
        vi.useFakeTimers();
        const s = cloneStartpage();
        s.enabled = true;
        s.columnsPreset = "4";
        document.body.innerHTML = "<ytd-rich-grid-renderer></ytd-rich-grid-renderer>";
        const el = document.querySelector<HTMLElement>("ytd-rich-grid-renderer")!;
        startpageGridFeature.pages.home!.run!(ctxFor(s));
        setViewport(900);
        window.dispatchEvent(new Event("resize"));
        vi.advanceTimersByTime(200);
        expect(el.style.getPropertyValue("--ytd-rich-grid-items-per-row")).toBe("4");
    });
});

describe("startpage-grid validate (baseWidth)", () => {
    it("accepts a dynamic slice with an in-range baseWidth", () => {
        const s = cloneStartpage();
        s.columnsPreset = "8";
        s.columnMode = "dynamic";
        s.baseWidth = 1920;
        expect(startpageGridFeature.validate!(s)).toEqual([]);
    });

    it("rejects baseWidth outside [MIN, MAX] when mode is dynamic", () => {
        const s = cloneStartpage();
        s.columnsPreset = "8";
        s.columnMode = "dynamic";
        s.baseWidth = MAX_BASE_WIDTH + 1;
        expect(startpageGridFeature.validate!(s).map((e) => e.path)).toContain("startpage.baseWidth");
        s.baseWidth = MIN_BASE_WIDTH - 1;
        expect(startpageGridFeature.validate!(s).map((e) => e.path)).toContain("startpage.baseWidth");
    });

    it("rejects non-integer baseWidth when mode is dynamic", () => {
        const s = cloneStartpage();
        s.columnsPreset = "8";
        s.columnMode = "dynamic";
        s.baseWidth = 1920.5;
        expect(startpageGridFeature.validate!(s).map((e) => e.path)).toContain("startpage.baseWidth");
    });

    it("does NOT flag baseWidth when mode is static", () => {
        const s = cloneStartpage();
        s.columnsPreset = "8";
        s.columnMode = "static";
        s.baseWidth = 99999;
        expect(startpageGridFeature.validate!(s)).toEqual([]);
    });
});

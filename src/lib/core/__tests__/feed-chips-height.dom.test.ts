// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    CHIP_BAR_HEIGHT_MARKER,
    feedChipsFeature,
    GLASS_HEIGHT_MARKER,
    restoreHomeChips,
    runHomeChips,
} from "../features/feed-chips";
import { CHIP_BAR_HEIGHT_PROP, GLASS_HEIGHT_PROP } from "../features/chip-layout";
import type { PageCtx } from "../page";
import { DEFAULT_SETTINGS, type ChipBarScroll, type ChipLayout, type Settings } from "../settings";

/**
 * DOM-pass tests for the home chip-bar height sync.
 *
 * The home bar's visible wrapper (`#chips-wrapper`) is `position:fixed` (live DOM 2026-11-23), so
 * its wrapped height never reaches the bar's flow box. The run pass mirrors the measured wrapper
 * height into the inline custom property `--yt-tweaks-chip-bar-h`, and the `fixed-overlay` stack
 * CSS consumes it. These tests pin the write/no-write contract, the self-heal on layout change and
 * the marker-based restore.
 */

/** Builds N synthetic home chip bars with the measured bar → wrapper → chips structure. */
function buildBars(count = 1): HTMLElement[] {
    document.body.innerHTML = "";
    const bars: HTMLElement[] = [];
    for (let i = 0; i < count; i++) {
        const bar = document.createElement("ytd-feed-filter-chip-bar-renderer");
        bar.innerHTML = `
            <div id="chips-wrapper">
                <div id="chips-content">
                    <div id="scroll-container">
                        <div id="chips"><yt-chip-cloud-chip-renderer></yt-chip-cloud-chip-renderer></div>
                    </div>
                </div>
            </div>`;
        document.body.append(bar);
        bars.push(bar);
    }
    return bars;
}

/** Stubs `getBoundingClientRect` on the bar's wrapper to a fixed height (jsdom has no layout). */
function stubWrapperHeight(bar: HTMLElement, height: number): void {
    // * Attribute form: with two bars in one document the duplicate `#chips-wrapper` ids make a
    //   scoped id lookup unreliable (nwsapi resolves against the document id map).
    const wrapper = bar.querySelector<HTMLElement>('[id="chips-wrapper"]');
    if (!wrapper) throw new Error("#chips-wrapper missing");
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 56,
        width: 1000,
        height,
        top: 56,
        left: 0,
        right: 1000,
        bottom: 56 + height,
        toJSON: () => ({}),
    } as DOMRect);
}

/** Builds a masthead with the frosted-glass backdrop and stubs its measured height. */
function buildMasthead(height = 56): HTMLElement {
    const masthead = document.createElement("ytd-masthead");
    masthead.id = "masthead";
    masthead.innerHTML = `<div id="masthead-container"><div id="frosted-glass"></div></div>`;
    document.body.append(masthead);
    vi.spyOn(masthead, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        width: 1000,
        height,
        top: 0,
        left: 0,
        right: 1000,
        bottom: height,
        toJSON: () => ({}),
    } as DOMRect);
    const glass = masthead.querySelector<HTMLElement>("#frosted-glass");
    if (!glass) throw new Error("#frosted-glass missing");
    return glass;
}

/** Builds a home PageCtx with the requested layout and scroll behaviour. */
function ctxWith(layout: ChipLayout, enabled = true, homeScroll: ChipBarScroll = "sticky"): PageCtx {
    const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
    settings.feedChips.enabled = enabled;
    settings.feedChips.layout = layout;
    settings.chipSettings.homeScroll = homeScroll;
    return { page: "home", locale: "de", settings };
}

/** Asserts the inline `!important` glass pin used by `hide`. */
function expectGlassPinned(glass: HTMLElement, px: number): void {
    expect(glass.style.getPropertyValue("height")).toBe(`${px}px`);
    expect(glass.style.getPropertyPriority("height")).toBe("important");
    expect(glass.style.getPropertyValue(GLASS_HEIGHT_PROP)).toBe("");
    expect(glass.getAttribute(GLASS_HEIGHT_MARKER)).toBe(String(px));
}

/** Asserts the custom-property glass pin used by `stack` sticky and `scroll`. */
function expectGlassProp(glass: HTMLElement, px: number): void {
    expect(glass.style.getPropertyValue(GLASS_HEIGHT_PROP)).toBe(`${px}px`);
    expect(glass.style.getPropertyValue("height")).toBe("");
    expect(glass.getAttribute(GLASS_HEIGHT_MARKER)).toBe(String(px));
}

/** Asserts the glass pin is gone (inline height, custom property and marker). */
function expectGlassCleared(glass: HTMLElement): void {
    expect(glass.style.getPropertyValue("height")).toBe("");
    expect(glass.style.getPropertyValue(GLASS_HEIGHT_PROP)).toBe("");
    expect(glass.hasAttribute(GLASS_HEIGHT_MARKER)).toBe(false);
}

/** Asserts the measured value landed on the bar. */
function expectHeight(bar: HTMLElement, px: number): void {
    expect(bar.style.getPropertyValue(CHIP_BAR_HEIGHT_PROP)).toBe(`${px}px`);
    expect(bar.getAttribute(CHIP_BAR_HEIGHT_MARKER)).toBe(String(px));
}

/** Asserts the bar carries neither the property nor the marker. */
function expectCleared(bar: HTMLElement): void {
    expect(bar.style.getPropertyValue(CHIP_BAR_HEIGHT_PROP)).toBe("");
    expect(bar.hasAttribute(CHIP_BAR_HEIGHT_MARKER)).toBe(false);
}

describe("feed-chips home height sync", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    it("mirrors the measured wrapper height into the bar property + marker", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);

        runHomeChips(ctxWith("stack"));

        expectHeight(bar, 72);
    });

    it("rounds a fractional wrapper height up (never clips a row)", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 71.2);

        runHomeChips(ctxWith("stack"));

        expectHeight(bar, 72);
    });

    it("does not re-write an unchanged measurement", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 36);
        const ctx = ctxWith("stack");
        runHomeChips(ctx);

        const setProperty = vi.spyOn(bar.style, "setProperty");
        runHomeChips(ctx);

        expect(setProperty).not.toHaveBeenCalled();
        expectHeight(bar, 36);
    });

    it("keeps the native fallback while the wrapper has no height (boot / hidden)", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 0);

        runHomeChips(ctxWith("stack"));

        expectCleared(bar);
    });

    it("covers every bar and keeps per-bar heights", () => {
        const bars = buildBars(2);
        stubWrapperHeight(bars[0], 60);
        stubWrapperHeight(bars[1], 92);

        runHomeChips(ctxWith("stack"));

        expectHeight(bars[0], 60);
        expectHeight(bars[1], 92);
    });

    it("self-heals when the layout is no longer stack", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        runHomeChips(ctxWith("stack"));
        expectHeight(bar, 72);

        runHomeChips(ctxWith("collapse"));

        expectCleared(bar);
    });

    it("self-heals when the feature is disabled", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        runHomeChips(ctxWith("stack"));
        expectHeight(bar, 72);

        runHomeChips(ctxWith("stack", false));

        expectCleared(bar);
    });

    it("pins the frosted glass to the measured masthead height for hide", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        const glass = buildMasthead(56);

        runHomeChips(ctxWith("hide"));

        expectGlassPinned(glass, 56);
        expectCleared(bar);
    });

    it("follows a non-56 masthead height", () => {
        buildBars();
        const glass = buildMasthead(64);

        runHomeChips(ctxWith("hide"));

        expectGlassPinned(glass, 64);
    });

    it("clears the stack bar height when switching to hide", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        const glass = buildMasthead(56);
        runHomeChips(ctxWith("stack"));
        expectHeight(bar, 72);

        runHomeChips(ctxWith("hide"));

        expectCleared(bar);
        expectGlassPinned(glass, 56);
    });

    it("switches the glass pin type when going from hide back to stack", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        const glass = buildMasthead(56);
        runHomeChips(ctxWith("hide"));
        expectGlassPinned(glass, 56);

        runHomeChips(ctxWith("stack"));

        expectGlassProp(glass, 56 + 72);
        expectHeight(bar, 72);
    });

    it("extends the backdrop to the wrapped rows for stack + sticky", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 88);
        const glass = buildMasthead(56);

        runHomeChips(ctxWith("stack"));

        expectHeight(bar, 88);
        expectGlassProp(glass, 56 + 88);
    });

    it("caps the backdrop at the masthead for stack + scroll", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 88);
        const glass = buildMasthead(56);

        runHomeChips(ctxWith("stack", true, "scroll"));

        expectCleared(bar);
        expectGlassProp(glass, 56);
    });

    it("caps the backdrop at the masthead for collapse + scroll", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 88);
        const glass = buildMasthead(64);

        runHomeChips(ctxWith("collapse", true, "scroll"));

        expectCleared(bar);
        expectGlassProp(glass, 64);
    });

    it("clears both artifacts for native collapse + sticky", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 88);
        const glass = buildMasthead(56);
        runHomeChips(ctxWith("stack"));
        expectGlassProp(glass, 144);

        runHomeChips(ctxWith("collapse"));

        expectCleared(bar);
        expectGlassCleared(glass);
    });

    it("restores both artifacts", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 72);
        const glass = buildMasthead(56);
        runHomeChips(ctxWith("hide"));
        expectGlassPinned(glass, 56);

        restoreHomeChips();

        expectGlassCleared(glass);
        expectCleared(bar);
    });

    it("does not throw when the masthead backdrop is absent", () => {
        buildBars();

        expect(() => runHomeChips(ctxWith("hide"))).not.toThrow();
    });

    it("restores every bar through the marker", () => {
        const bars = buildBars(2);
        stubWrapperHeight(bars[0], 60);
        stubWrapperHeight(bars[1], 80);
        runHomeChips(ctxWith("stack"));

        restoreHomeChips();

        for (const bar of bars) expectCleared(bar);
    });

    it("is wired into the feature's home run/restore behaviors", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 64);
        const behavior = feedChipsFeature.pages.home;
        const ctx = ctxWith("stack");

        behavior?.run?.(ctx);
        expectHeight(bar, 64);

        behavior?.restore?.();
        expectCleared(bar);
    });

    it("uses the uniform slice when chip scope mode is uniform", () => {
        const [bar] = buildBars();
        stubWrapperHeight(bar, 40);
        const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
        settings.chipSettings.mode = "uniform";
        settings.chipSettings.uniform.enabled = true;
        settings.chipSettings.uniform.layout = "stack";
        settings.feedChips.enabled = true;
        settings.feedChips.layout = "collapse";
        const ctx: PageCtx = { page: "home", locale: "de", settings };

        runHomeChips(ctx);

        expectHeight(bar, 40);
    });
});

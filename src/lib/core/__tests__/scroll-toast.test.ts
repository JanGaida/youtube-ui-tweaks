import { describe, expect, it } from "vitest";
import {
    DEFAULT_SETTINGS,
    SCROLL_TOAST_HOVER_ZONE_WIDTH_PX,
    SCROLL_TOAST_SIZE_MAP,
    type ScrollToastSettings,
} from "../settings";
import type { PageCtx } from "../page";
import {
    applyTouchFallback,
    isBottomActionable,
    isInsideHoverZone,
    isTopActionable,
    normalizeScrollToast,
    resolveBottomTarget,
    resolveChipLabels,
    resolveHoverRangePx,
    resolveTimeoutMs,
    resolveTopTarget,
    resolveTolerancePx,
    resolveVisibleChips,
    scrollToastFeature,
    toastColorCss,
    validateScrollToast,
    type ChipVisibilityInput,
} from "../features/scroll-toast";

/** Shipped slice with explicit overrides (keeps each test focused). */
function settings(overrides: Partial<ScrollToastSettings> = {}): ScrollToastSettings {
    return { ...DEFAULT_SETTINGS.scrollToast, ...overrides };
}

/** Page context used by the CSS behavior. */
function ctxFor(s: ScrollToastSettings, page: "watch" | "shorts" = "watch"): PageCtx {
    return { page, locale: "en", settings: { ...DEFAULT_SETTINGS, scrollToast: s } };
}

/** CSS emitted by the feature for one slice. */
function cssFor(s: ScrollToastSettings): string {
    return scrollToastFeature.pages["*"]!.css!(s, ctxFor(s)).join("\n");
}

/** Visibility input with everything actionable and no active trigger. */
function visibilityInput(overrides: Partial<ChipVisibilityInput> = {}): ChipVisibilityInput {
    return {
        settings: settings(),
        topActionable: true,
        bottomActionable: true,
        hoverChip: null,
        scrollChip: null,
        scrollActive: false,
        panelOpen: false,
        ...overrides,
    };
}

describe("scroll-toast settings normalization", () => {
    it("fills a missing slice with the shipped defaults", () => {
        expect(normalizeScrollToast(undefined)).toEqual(DEFAULT_SETTINGS.scrollToast);
        expect(normalizeScrollToast(null)).toEqual(DEFAULT_SETTINGS.scrollToast);
        expect(normalizeScrollToast({})).toEqual(DEFAULT_SETTINGS.scrollToast);
    });

    it("keeps valid values and rejects invalid enums/booleans", () => {
        expect(
            normalizeScrollToast({
                enabled: false,
                top: false,
                behaviour: "combined",
                hoverRange: "large",
                timeout: "never",
                style: "text",
                surface: "strong",
                shadow: "normal",
                shadowSize: "normal",
                color: "blue",
                colorHex: "#123456",
                position: "center",
                size: "custom",
                sizeCustom: 48,
                sizeCustomUnit: "rem",
                edgeOffset: 24,
            }),
        ).toEqual({
            ...DEFAULT_SETTINGS.scrollToast,
            enabled: false,
            top: false,
            behaviour: "combined",
            hoverRange: "large",
            timeout: "never",
            style: "text",
            surface: "strong",
            shadow: "normal",
            shadowSize: "normal",
            color: "blue",
            colorHex: "#123456",
            position: "center",
            size: "custom",
            sizeCustom: 48,
            sizeCustomUnit: "rem",
            edgeOffset: 24,
        });

        expect(
            normalizeScrollToast({
                enabled: "yes",
                top: 1,
                behaviour: "sometimes",
                hoverRange: "huge",
                timeout: "soon",
                style: "box",
                surface: "glass",
                shadow: "huge",
                shadowSize: "gigantic",
                color: "pink",
                colorHex: 5,
                position: "top",
                size: "huge",
                sizeCustom: "big",
                sizeCustomUnit: "vh",
                edgeOffset: "wide",
            }),
        ).toEqual(DEFAULT_SETTINGS.scrollToast);
    });

    it("clamps custom height and edge offset", () => {
        const clamped = normalizeScrollToast({
            sizeCustom: 500,
            edgeOffset: -5,
        });
        expect(clamped.sizeCustom).toBe(96);
        expect(clamped.edgeOffset).toBe(0);
        expect(clamped.sizeCustomUnit).toBe("px");

        expect(normalizeScrollToast({ sizeCustom: 0 }).sizeCustom).toBe(1);
    });

    it("pins the size presets to the shipped chip heights", () => {
        expect(SCROLL_TOAST_SIZE_MAP).toEqual({ small: 26, medium: 32, large: 40 });
    });

    it("normalizes the click tolerance enum and clamps its custom value", () => {
        expect(normalizeScrollToast({ tolerance: "huge" }).tolerance).toBe("off");
        expect(normalizeScrollToast({ tolerance: "large" }).tolerance).toBe("large");
        expect(normalizeScrollToast({ tolerance: "custom" }).tolerance).toBe("custom");
        expect(normalizeScrollToast({ toleranceCustom: 500 }).toleranceCustom).toBe(64);
        expect(normalizeScrollToast({ toleranceCustom: -5 }).toleranceCustom).toBe(0);
        expect(normalizeScrollToast({ toleranceCustom: "wide" }).toleranceCustom).toBe(16);
    });

    it("normalizes the elevation enums and keeps a valid triple", () => {
        expect(normalizeScrollToast({ surface: "glass" }).surface).toBe("minimal");
        expect(normalizeScrollToast({ shadow: "huge" }).shadow).toBe("minimal");
        expect(normalizeScrollToast({ shadowSize: "gigantic" }).shadowSize).toBe("minimal");
        expect(normalizeScrollToast({ surface: "off", shadow: "strong", shadowSize: "normal" })).toMatchObject({
            surface: "off",
            shadow: "strong",
            shadowSize: "normal",
        });
    });

    it("maps the legacy chip style to icon+text", () => {
        expect(normalizeScrollToast({ style: "chip" }).style).toBe("icon+text");
    });

    it("applies the touch fallback only to hover-dependent behaviours", () => {
        expect(applyTouchFallback(settings({ behaviour: "hover" }), true).behaviour).toBe("always");
        expect(applyTouchFallback(settings({ behaviour: "combined" }), true).behaviour).toBe("scroll");
        expect(applyTouchFallback(settings({ behaviour: "scroll" }), true).behaviour).toBe("scroll");
        expect(applyTouchFallback(settings({ behaviour: "always" }), true).behaviour).toBe("always");
        expect(applyTouchFallback(settings({ behaviour: "hover" }), false).behaviour).toBe("hover");
    });
});

describe("scroll-toast timing and hover geometry", () => {
    it("maps timeout presets to milliseconds", () => {
        expect(resolveTimeoutMs("never")).toBe(0);
        expect(resolveTimeoutMs("fast")).toBe(1500);
        expect(resolveTimeoutMs("normal")).toBe(3000);
        expect(resolveTimeoutMs("slow")).toBe(6000);
        expect(resolveTimeoutMs("nope" as never)).toBe(3000);
    });

    it("maps hover ranges to viewport fractions with a chip-size floor", () => {
        expect(resolveHoverRangePx("small", 800)).toBe(80);
        expect(resolveHoverRangePx("normal", 800)).toBe(100);
        expect(resolveHoverRangePx("wide", 800)).toBe(133);
        expect(resolveHoverRangePx("large", 800)).toBe(200);
        expect(resolveHoverRangePx("small", 100)).toBe(56);
        expect(resolveHoverRangePx("normal", 0)).toBe(56);
        expect(resolveHoverRangePx("bogus" as never, 800)).toBe(100);
    });

    it("maps the click tolerance presets and clamps the custom value", () => {
        expect(resolveTolerancePx("off", 40)).toBe(0);
        expect(resolveTolerancePx("small", 40)).toBe(8);
        expect(resolveTolerancePx("medium", 40)).toBe(16);
        expect(resolveTolerancePx("large", 40)).toBe(24);
        expect(resolveTolerancePx("custom", 40)).toBe(40);
        expect(resolveTolerancePx("custom", 500)).toBe(64);
        expect(resolveTolerancePx("custom", -3)).toBe(0);
        expect(resolveTolerancePx("custom", Number.NaN)).toBe(16);
        expect(resolveTolerancePx("bogus" as never, 40)).toBe(0);
    });

    it("never falls below the derived chip floor", () => {
        expect(resolveHoverRangePx("small", 800, 96)).toBe(96);
        expect(resolveHoverRangePx("normal", 2000, 300)).toBe(300);
        expect(resolveHoverRangePx("normal", 2000, 20)).toBe(250);
        expect(resolveHoverRangePx("normal", 2000, Number.NaN)).toBe(250);
    });

    it("only hits the right-edge corner bands", () => {
        const width = 1000;
        const height = 800;
        const topOffset = 56;
        const range = 100;

        expect(isInsideHoverZone(width - 100, 100, width, height, topOffset, range)).toBe("top");
        expect(isInsideHoverZone(width - 100, 760, width, height, topOffset, range)).toBe("bottom");
        expect(isInsideHoverZone(width - SCROLL_TOAST_HOVER_ZONE_WIDTH_PX, 100, width, height, topOffset, range)).toBe(
            "top",
        );
        expect(
            isInsideHoverZone(width - SCROLL_TOAST_HOVER_ZONE_WIDTH_PX - 1, 100, width, height, topOffset, range),
        ).toBeNull();
        expect(isInsideHoverZone(width - 100, 40, width, height, topOffset, range)).toBeNull();
        expect(isInsideHoverZone(width - 100, 400, width, height, topOffset, range)).toBeNull();
        expect(isInsideHoverZone(width - 100, 100, width, height, topOffset, 0)).toBeNull();
    });

    it("prefers the nearer band when both zones overlap", () => {
        expect(isInsideHoverZone(950, 60, 1000, 120, 0, 100)).toBe("top");
        expect(isInsideHoverZone(950, 90, 1000, 120, 0, 100)).toBe("bottom");
    });

    it("anchors the band at the configured position", () => {
        const width = 1000;
        const height = 800;
        const topOffset = 56;
        const range = 100;

        expect(isInsideHoverZone(10, 100, width, height, topOffset, range, "left", 160)).toBe("top");
        expect(isInsideHoverZone(200, 100, width, height, topOffset, range, "left", 160)).toBeNull();
        expect(isInsideHoverZone(500, 100, width, height, topOffset, range, "center", 160)).toBe("top");
        expect(isInsideHoverZone(400, 100, width, height, topOffset, range, "center", 160)).toBeNull();
        expect(isInsideHoverZone(990, 760, width, height, topOffset, range, "right", 160)).toBe("bottom");
    });

    it("widens the band to a measured wide chip", () => {
        const width = 1000;
        const height = 800;
        const topOffset = 56;
        const range = 100;

        expect(isInsideHoverZone(800, 100, width, height, topOffset, range, "right", 200)).toBe("top");
        expect(isInsideHoverZone(995, 100, width, height, topOffset, range, "right", 200)).toBe("top");
        expect(isInsideHoverZone(799, 100, width, height, topOffset, range, "right", 200)).toBeNull();
        expect(isInsideHoverZone(839, 100, width, height, topOffset, range, "right", 160)).toBeNull();
    });
});

describe("scroll-toast jump targets", () => {
    it("always resolves the top target to the page top", () => {
        expect(resolveTopTarget(2000)).toBe(0);
        expect(resolveTopTarget(0)).toBe(0);
        expect(resolveTopTarget(-10)).toBe(0);
    });

    it("resolves the bottom target to the document end", () => {
        expect(resolveBottomTarget(5000)).toBe(5000);
        expect(resolveBottomTarget(0)).toBe(0);
        expect(resolveBottomTarget(-10)).toBe(0);
        expect(resolveBottomTarget(Number.NaN)).toBe(0);
        expect(resolveBottomTarget(Number.POSITIVE_INFINITY)).toBe(0);
    });

    it("makes the top chip actionable as soon as the page can scroll up", () => {
        expect(isTopActionable(0)).toBe(false);
        expect(isTopActionable(2)).toBe(false);
        expect(isTopActionable(3)).toBe(true);
        expect(isTopActionable(1000)).toBe(true);
    });

    it("hides the bottom chip at the document end", () => {
        expect(isBottomActionable(4000, 5000)).toBe(true);
        expect(isBottomActionable(4998, 5000)).toBe(false);
        expect(isBottomActionable(5000, 5000)).toBe(false);
    });
});

describe("scroll-toast visibility state machine", () => {
    it("shows both actionable chips in always mode", () => {
        expect(resolveVisibleChips(visibilityInput({ settings: settings({ behaviour: "always" }) }))).toEqual({
            top: true,
            bottom: true,
        });
    });

    it("shows the top chip in always mode while the player is visible", () => {
        expect(
            resolveVisibleChips(visibilityInput({ settings: settings({ behaviour: "always" }), topActionable: true }))
                .top,
        ).toBe(true);
    });

    it("shows only the hovered chip in hover mode", () => {
        const hoverSettings = settings({ behaviour: "hover" });
        expect(resolveVisibleChips(visibilityInput({ settings: hoverSettings, hoverChip: "top" }))).toEqual({
            top: true,
            bottom: false,
        });
        expect(resolveVisibleChips(visibilityInput({ settings: hoverSettings, hoverChip: "bottom" }))).toEqual({
            top: false,
            bottom: true,
        });
        expect(resolveVisibleChips(visibilityInput({ settings: hoverSettings }))).toEqual({
            top: false,
            bottom: false,
        });
    });

    it("shows only the direction chip while its scroll window is active", () => {
        const scrollSettings = settings({ behaviour: "scroll" });
        expect(
            resolveVisibleChips(
                visibilityInput({ settings: scrollSettings, scrollChip: "bottom", scrollActive: true }),
            ),
        ).toEqual({ top: false, bottom: true });
        expect(
            resolveVisibleChips(
                visibilityInput({ settings: scrollSettings, scrollChip: "bottom", scrollActive: false }),
            ),
        ).toEqual({ top: false, bottom: false });
    });

    it("unions hover and scroll in combined mode", () => {
        const combinedSettings = settings({ behaviour: "combined" });
        expect(
            resolveVisibleChips(
                visibilityInput({
                    settings: combinedSettings,
                    hoverChip: "top",
                    scrollChip: "bottom",
                    scrollActive: true,
                }),
            ),
        ).toEqual({ top: true, bottom: true });
        expect(
            resolveVisibleChips(
                visibilityInput({ settings: combinedSettings, scrollChip: "bottom", scrollActive: true }),
            ),
        ).toEqual({ top: false, bottom: true });
    });

    it("respects the master gate, per-chip gates, actionability and the panel", () => {
        const always = settings({ behaviour: "always" });
        expect(resolveVisibleChips(visibilityInput({ settings: { ...always, enabled: false } }))).toEqual({
            top: false,
            bottom: false,
        });
        expect(resolveVisibleChips(visibilityInput({ settings: { ...always, top: false } }))).toEqual({
            top: false,
            bottom: true,
        });
        expect(
            resolveVisibleChips(visibilityInput({ settings: always, topActionable: false, bottomActionable: false })),
        ).toEqual({ top: false, bottom: false });
        expect(resolveVisibleChips(visibilityInput({ settings: always, panelOpen: true }))).toEqual({
            top: false,
            bottom: false,
        });
    });
});

describe("scroll-toast colors", () => {
    it("emits no color rule for the native default surface", () => {
        expect(toastColorCss("default", "#cc0000")).toEqual([]);
    });

    it("uses the shared active-chip presets and contrast text", () => {
        const blue = toastColorCss("blue", "");
        expect(blue[0]).toContain("background-color:#0047b3");
        expect(blue[0]).toContain("color:#fff");
        expect(blue[1]).toContain("color-mix(in srgb, #0047b3 82%, #fff)");
        expect(blue[2]).toContain(":active");
        expect(blue[2]).toContain("color-mix(in srgb, #0047b3 70%, #fff)");

        const white = toastColorCss("white", "");
        expect(white[0]).toContain("background-color:#f1f1f1");
        expect(white[0]).toContain("color:#0f0f0f");
        expect(white[1]).toContain("color-mix(in srgb, #f1f1f1 82%, #000)");
        expect(white[2]).toContain("color-mix(in srgb, #f1f1f1 70%, #000)");
    });

    it("accepts a valid custom hex and rejects an invalid one", () => {
        expect(toastColorCss("custom", "#123456")).toHaveLength(3);
        expect(toastColorCss("custom", "red")).toEqual([]);
    });

    it("validates the custom hex field", () => {
        expect(validateScrollToast({ color: "custom", colorHex: "#123456" })).toEqual([]);
        expect(validateScrollToast({ color: "custom", colorHex: "nope" })).toEqual([
            { path: "scrollToast.colorHex", message: "Must be a hex color (#rgb | #rrggbb | #rrggbbaa)" },
        ]);
        expect(validateScrollToast({ color: "blue" })).toEqual([]);
    });
});

describe("scroll-toast stylesheet", () => {
    it("emits the three anatomy variants and the configured color", () => {
        const css = cssFor(settings({ style: "text", color: "blue" }));
        expect(css).toContain('[data-style="text"] .yt-tweaks-scroll-toast-label');
        expect(css).toContain('[data-style="icon+text"] .yt-tweaks-scroll-toast-label');
        expect(css).toContain('[data-style="text"] .yt-tweaks-scroll-toast-btn svg { display: none; }');
        expect(css).toContain("background-color:#0047b3");
    });

    it("drops the color override for a default surface and on Shorts", () => {
        expect(cssFor(settings({ color: "default" }))).not.toContain("background-color:#0047b3");

        const s = settings({ color: "blue" });
        expect(scrollToastFeature.pages["*"]!.css!(s, ctxFor(s, "shorts"))).toEqual([]);
    });

    it("emits position, edge offset and the derived chip anatomy", () => {
        const css = cssFor(settings({ position: "left", size: "large", edgeOffset: 24 }));
        expect(css).toContain("--st-size: 40px");
        expect(css).toContain("--st-edge: 24px");
        expect(css).toContain('.yt-tweaks-scroll-toast[data-position="left"] { align-items: flex-start; }');
        expect(css).toContain('.yt-tweaks-scroll-toast[data-position="center"] { align-items: center; }');
        expect(css).toContain("calc(var(--st-size) * 0.375 + 1px)");
        expect(css).toContain("calc(var(--st-size) * 0.40625)");
        expect(css).toContain("calc(var(--st-size) * 0.5625)");
        expect(css).toContain("calc(var(--st-size) * 1.25)");
        expect(css).toContain("calc(var(--st-size) * 0.625)");
        expect(css).toContain("margin-top: auto");
    });

    it("writes the custom chip height in its active unit", () => {
        expect(cssFor(settings({ size: "custom", sizeCustom: 2.5, sizeCustomUnit: "rem" }))).toContain(
            "--st-size: 2.5rem",
        );
        expect(cssFor(settings({ size: "custom", sizeCustom: 4, sizeCustomUnit: "vw" }))).toContain("--st-size: 4vw");
        expect(cssFor(settings({ size: "small" }))).toContain("--st-size: 26px");
    });

    it("emits the tolerance hit ring and its surface-only highlight above zero", () => {
        const ring = cssFor(settings({ tolerance: "large" }));
        expect(ring).toContain("--st-tol: 24px");
        // * Paint-free hit ring: no border and no background at the tolerance boundary.
        expect(ring).toContain(
            '.yt-tweaks-scroll-toast-btn::before { content: ""; position: absolute; inset: calc(-1 * var(--st-tol)); border-radius: inherit; }',
        );
        // * The chip is borderless; approaching the ring only brightens the surface (base hover).
        expect(ring).not.toContain("border-color: rgba(255, 255, 255, 0.55)");
        // * No hover glow and no shadow swap: the gradient stays identical in every state.
        expect(ring).not.toContain("0 0 10px rgba(255, 255, 255, 0.2)");
        expect(ring).toContain("filter: brightness(1.5)");
        expect(ring).toContain('[data-tol-hit="true"] { animation: yt-tweaks-scroll-toast-tol-pulse 200ms ease-out; }');
        expect(ring).not.toContain('data-tol-hit="true"]::before');
        expect(ring).not.toContain(":hover::before");

        const custom = cssFor(settings({ tolerance: "custom", toleranceCustom: 40 }));
        expect(custom).toContain("--st-tol: 40px");

        const off = cssFor(settings({ tolerance: "off" }));
        expect(off).toContain("--st-tol: 0px");
        expect(off).not.toContain(".yt-tweaks-scroll-toast-btn::before");
        expect(off).not.toContain("data-tol-hit");
    });

    it("adds a coarse-pointer hit ring and press feedback independently of the tolerance", () => {
        const off = cssFor(settings({ tolerance: "off" }));
        expect(off).toContain("@media (pointer: coarse)");
        expect(off).toContain(
            '.yt-tweaks-scroll-toast-btn::after { content: ""; position: absolute; inset: -6px; border-radius: inherit; }',
        );
        expect(off).toContain("touch-action: manipulation");
        expect(off).toContain('[data-visible="true"]:active { background: #4a4a4a; }');

        const tolerance = cssFor(settings({ tolerance: "large" }));
        // * Both rings coexist: tolerance `::before` and the coarse `::after`.
        expect(tolerance).toContain(".yt-tweaks-scroll-toast-btn::before");
        expect(tolerance).toContain(".yt-tweaks-scroll-toast-btn::after");
    });

    it("paints the chip with the opaque elevated surface and a wide spread gradient shadow (no border)", () => {
        const css = cssFor(settings());
        expect(css).toContain("background: #272727");
        expect(css).toContain("border: 0");
        expect(css).not.toContain("border: 1px solid rgba(255, 255, 255, 0.2)");
        expect(css).not.toContain("0 0 0 1px rgba(0, 0, 0, 0.35)");
        expect(css).toContain("box-shadow: 0 0 8px 4px rgba(0, 0, 0, 0.45), 0 0 16px 8px rgba(0, 0, 0, 0.28)");
        expect(css).not.toContain("0 2px 8px rgba(0, 0, 0, 0.45)");
        expect(css).not.toContain("rgba(15, 15, 15, 0.82)");
    });

    it("emits the outer shadow layers from intensity and extent", () => {
        expect(cssFor(settings())).toContain(
            "box-shadow: 0 0 8px 4px rgba(0, 0, 0, 0.45), 0 0 16px 8px rgba(0, 0, 0, 0.28);",
        );
        expect(cssFor(settings({ shadow: "normal", shadowSize: "normal" }))).toContain(
            "box-shadow: 0 0 12px 6px rgba(0, 0, 0, 0.55), 0 0 24px 12px rgba(0, 0, 0, 0.36);",
        );
        expect(cssFor(settings({ shadow: "strong", shadowSize: "strong" }))).toContain(
            "box-shadow: 0 0 18px 9px rgba(0, 0, 0, 0.68), 0 0 36px 18px rgba(0, 0, 0, 0.46);",
        );
        expect(cssFor(settings({ shadow: "off" }))).toContain("box-shadow: none;");
    });

    it("removes the fill and the color override for surface off", () => {
        const css = cssFor(settings({ surface: "off", color: "blue" }));
        expect(css).toContain("background: transparent;");
        expect(css).not.toContain("background-color:#0047b3");
        expect(css).toContain("text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85)");
        expect(css).toContain("filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85))");
        expect(css).toContain('[data-surface="off"] .yt-tweaks-scroll-toast-btn');
    });

    it("adds the currentColor contour for normal and strong surfaces", () => {
        expect(cssFor(settings({ surface: "normal" }))).toContain(
            "inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent)",
        );
        const strong = cssFor(settings({ surface: "strong" }));
        expect(strong).toContain("inset 0 0 0 1px color-mix(in srgb, currentColor 38%, transparent)");
        expect(strong).toContain("inset 0 1px 0 color-mix(in srgb, currentColor 16%, transparent)");
        expect(cssFor(settings({ surface: "minimal" }))).not.toContain("inset 0 0 0 1px");
    });

    it("lists every scroll-toast settings path in liveApplyKeys", () => {
        const keys = Object.keys(DEFAULT_SETTINGS.scrollToast).map((key) => `scrollToast.${key}`);
        expect(scrollToastFeature.liveApplyKeys).toEqual(expect.arrayContaining(keys));
    });
});

describe("scroll-toast labels and page anchors", () => {
    it("resolves German and English labels", () => {
        expect(resolveChipLabels("de")).toEqual({
            top: "Oben",
            bottom: "Unten",
            ariaTop: "Nach oben springen",
            ariaBottom: "Nach unten springen",
        });
        expect(resolveChipLabels("de-DE").top).toBe("Oben");
        expect(resolveChipLabels("en").top).toBe("Top");
        expect(resolveChipLabels("fr").top).toBe("Top");
    });
});

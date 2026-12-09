// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { previewDelayFeature, resolvePreviewDelayMs, restorePreviewDelay } from "../features/preview-delay";
import type { PageCtx } from "../page";
import {
    DEFAULT_SETTINGS,
    PREVIEW_DELAY_CUSTOM_MAX,
    PREVIEW_DELAY_CUSTOM_MIN,
    PREVIEW_DELAY_PRESET_MS,
    type PreviewDelaySettings,
} from "../settings";

/**
 * Preview-delay tests: preset resolution, validator contract, CSS contract (the constant gate
 * rule is emitted and keyed off the document attribute), and the reconciling run/restore
 * lifecycle (gate attribute, markers, listeners).
 */
describe("preview-delay preset table", () => {
    it("pins the concrete preset values (single numeric source of truth)", () => {
        expect(PREVIEW_DELAY_PRESET_MS).toEqual({ off: 0, short: 500, normal: 1000, long: 2000 });
    });

    it("is ascending after off", () => {
        const values = Object.values(PREVIEW_DELAY_PRESET_MS);
        expect(values[0]).toBe(0);
        for (let i = 1; i < values.length; i++) {
            expect(values[i]).toBeGreaterThan(values[i - 1] ?? 0);
        }
    });
});

describe("resolvePreviewDelayMs", () => {
    it("resolves every concrete preset", () => {
        for (const [preset, expected] of Object.entries(PREVIEW_DELAY_PRESET_MS)) {
            const cfg = { preset, customMs: 4321 } as unknown as PreviewDelaySettings;
            expect(resolvePreviewDelayMs(cfg), preset).toBe(expected);
        }
    });

    it("uses customMs only for the custom preset", () => {
        expect(resolvePreviewDelayMs({ preset: "custom", customMs: 1500 })).toBe(1500);
        expect(resolvePreviewDelayMs({ preset: "normal", customMs: 1500 })).toBe(PREVIEW_DELAY_PRESET_MS.normal);
    });

    it("clamps customMs into the declared stepper range", () => {
        expect(resolvePreviewDelayMs({ preset: "custom", customMs: 0 })).toBe(PREVIEW_DELAY_CUSTOM_MIN);
        expect(resolvePreviewDelayMs({ preset: "custom", customMs: 99999 })).toBe(PREVIEW_DELAY_CUSTOM_MAX);
    });

    it("fails safe to 0 for non-finite custom values and unknown presets", () => {
        expect(resolvePreviewDelayMs({ preset: "custom", customMs: Number.NaN })).toBe(0);
        expect(resolvePreviewDelayMs({ preset: "gigantic", customMs: 1500 } as unknown as PreviewDelaySettings)).toBe(
            0,
        );
    });
});

describe("preview-delay validate", () => {
    const valid = structuredClone(DEFAULT_SETTINGS.previewDelay) as PreviewDelaySettings;

    it("accepts the shipped default config (normal preset)", () => {
        expect(previewDelayFeature.validate!(valid)).toEqual([]);
    });

    it("accepts every preset and the custom range bounds", () => {
        for (const preset of ["off", "short", "normal", "long", "custom"] as const) {
            for (const customMs of [PREVIEW_DELAY_CUSTOM_MIN, 2000, PREVIEW_DELAY_CUSTOM_MAX]) {
                const s = { preset, customMs } as PreviewDelaySettings;
                expect(previewDelayFeature.validate!(s), `${preset}/${customMs}`).toEqual([]);
            }
        }
    });

    it("rejects an unknown preset", () => {
        const s = { preset: "gigantic", customMs: 1000 } as unknown as PreviewDelaySettings;
        const errors = previewDelayFeature.validate!(s);
        expect(errors.map((e) => e.path)).toContain("previewDelay.preset");
    });

    it("rejects a non-number and an out-of-range customMs", () => {
        const nonNumber = { preset: "custom", customMs: "1500" } as unknown as PreviewDelaySettings;
        expect(previewDelayFeature.validate!(nonNumber).map((e) => e.path)).toContain("previewDelay.customMs");

        const tooLow = { preset: "custom", customMs: PREVIEW_DELAY_CUSTOM_MIN - 1 };
        expect(previewDelayFeature.validate!(tooLow).map((e) => e.path)).toContain("previewDelay.customMs");

        const tooHigh = { preset: "custom", customMs: PREVIEW_DELAY_CUSTOM_MAX + 1 };
        expect(previewDelayFeature.validate!(tooHigh).map((e) => e.path)).toContain("previewDelay.customMs");
    });
});

describe("preview-delay CSS contract", () => {
    it("css() emits the attribute-keyed gate rule", () => {
        const s = structuredClone(DEFAULT_SETTINGS.previewDelay) as PreviewDelaySettings;
        s.preset = "custom";
        s.customMs = 2000;
        const css = previewDelayFeature.pages.home!.css!(s, undefined as never);
        expect(css).toHaveLength(1);
        expect(css[0]).toContain("html[data-yt-tweaks-preview-gate]");
        expect(css[0]).toContain("#video-preview");
        expect(css[0]).toContain("visibility: hidden !important");
    });

    it("emits the same rule even when off (state is the attribute, not the rule)", () => {
        const s = structuredClone(DEFAULT_SETTINGS.previewDelay) as PreviewDelaySettings;
        s.preset = "off";
        const css = previewDelayFeature.pages.home!.css!(s, undefined as never);
        expect(css).toHaveLength(1);
        expect(css[0]).toContain("html[data-yt-tweaks-preview-gate]");
    });
});

describe("preview-delay run/restore", () => {
    const GATE_ATTR = "data-yt-tweaks-preview-gate";
    const MARKER = "data-yt-tweaks-preview";

    function makeCtx(preset: PreviewDelaySettings["preset"], customMs = 2000): PageCtx {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.previewDelay = { preset, customMs };
        return { page: "home", locale: "de", settings };
    }

    function makeItem(): HTMLElement {
        const item = document.createElement("ytd-rich-item-renderer");
        document.body.appendChild(item);
        return item;
    }

    function enter(item: HTMLElement): void {
        item.dispatchEvent(new MouseEvent("pointerenter", { bubbles: false }));
    }

    beforeEach(() => {
        restorePreviewDelay();
        vi.useFakeTimers();
    });

    afterEach(() => {
        restorePreviewDelay();
        vi.useRealTimers();
        document.body.innerHTML = "";
    });

    it("normal preset gates on hover and lifts the attribute after the timer", () => {
        const item = makeItem();
        previewDelayFeature.pages.home!.run!(makeCtx("normal"));

        expect(item.getAttribute(MARKER)).toBe("armed");
        // * The gate is not applied at boot — only a pending delay needs it.
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        enter(item);
        expect(item.getAttribute(MARKER)).toBe("pending");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(true);

        vi.advanceTimersByTime(1000);
        expect(item.getAttribute(MARKER)).toBe("shown");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);
    });

    it("off preset reconciles: removes marker, listener and gate attribute", () => {
        const item = makeItem();
        previewDelayFeature.pages.home!.run!(makeCtx("normal"));
        enter(item);
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(true);

        previewDelayFeature.pages.home!.run!(makeCtx("off"));
        expect(item.hasAttribute(MARKER)).toBe(false);
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        // * Listener is gone: a fresh enter must not re-arm or re-gate.
        enter(item);
        expect(item.hasAttribute(MARKER)).toBe(false);
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);
    });
});

describe("preview-delay feature metadata", () => {
    it("registers for grid pages only (home, subscriptions, channel — not watch/search/shorts)", () => {
        const pages = Object.keys(previewDelayFeature.pages);
        expect(pages).toEqual(expect.arrayContaining(["home", "subscriptions", "channel"]));
        expect(pages).not.toContain("watch");
        expect(pages).not.toContain("search");
        expect(pages).not.toContain("shorts");
    });

    it("liveApplyKeys cover preset + customMs", () => {
        expect(previewDelayFeature.liveApplyKeys).toEqual(
            expect.arrayContaining(["previewDelay.preset", "previewDelay.customMs"]),
        );
    });
});

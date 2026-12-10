import { describe, expect, it } from "vitest";
import { mastheadButtonsFeature } from "../features/masthead-buttons";
import { DEFAULT_SETTINGS, type MastheadSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Custom masthead buttons are DOM-injected; their CSS hook must cover pointer hover and
 * touch (press feedback + a 44 px coarse hit ring) without changing the 40 px visual box.
 */
const build = (overrides: Partial<MastheadSettings>): string[] => {
    const slice: MastheadSettings = { ...DEFAULT_SETTINGS.styling.masthead, ...overrides };
    const css = mastheadButtonsFeature.pages["*"]?.css;
    if (!css) throw new Error("masthead-buttons feature has no * css builder");
    return css(slice, {} as PageCtx);
};

describe("masthead-buttons touch CSS", () => {
    it("emits hover (pointer only), active press and the coarse 44 px hit ring", () => {
        const css = build({}).join("\n");
        expect(css).toContain("@media (hover: hover) { .yt-tweaks-masthead-btn:hover");
        expect(css).toContain(".yt-tweaks-masthead-btn:active");
        expect(css).toContain("@media (pointer: coarse)");
        expect(css).toContain(".yt-tweaks-masthead-btn::after");
        expect(css).toContain("inset: -2px");
        expect(css).toContain("touch-action: manipulation");
    });

    it("emits nothing when neither custom buttons nor the replacement home button render", () => {
        expect(build({ buttonsEnabled: false, logoMode: "default" })).toEqual([]);
        expect(build({ buttonsEnabled: false, leftEnabled: false, logoMode: "custom-home" })).toEqual([]);
    });

    it("still emits when only the replacement home button renders", () => {
        const css = build({ buttonsEnabled: false, leftEnabled: true, logoMode: "custom-home" });
        expect(css.join("\n")).toContain(".yt-tweaks-masthead-btn");
    });
});

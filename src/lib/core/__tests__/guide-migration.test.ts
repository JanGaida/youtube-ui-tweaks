import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadSettings, DEFAULT_SETTINGS } from "../settings";

/**
 * Migration tests for the guide surface/presentation model.
 *
 * Pure-logic (node env) — mocks GM_getValue to return a saved-settings JSON string, then
 * verifies that loadSettings() maps every legacy key and removes it.
 */

function mockGmGetValue(saved: unknown): void {
    vi.stubGlobal("GM_getValue", (_key: string, _default: string) => JSON.stringify(saved));
}

function unmockGm(): void {
    vi.unstubAllGlobals();
}

function savedWithLegacyGuide(): Record<string, unknown> {
    return structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
}

describe("menuSidebarMode → guide.surface + guide.launcher", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it.each([
        ["standard", "standard", "native"],
        ["hidden", "hidden", "hidden"],
        ["toggle", "drawer-only", "native"],
        ["minimal", "drawer-only", "native"],
    ])("%s → surface=%s, launcher=%s", (oldMode, surface, launcher) => {
        const saved = savedWithLegacyGuide();
        const masthead = (saved.styling as Record<string, unknown>).masthead as Record<string, unknown>;
        masthead.menuSidebarMode = oldMode;
        delete (saved as Record<string, unknown>).guide;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.surface).toBe(surface);
        expect(result.guide.launcher).toBe(launcher);
        expect((result.styling.masthead as unknown as Record<string, unknown>).menuSidebarMode).toBeUndefined();
    });

    it("toggle also sets presentation=float", () => {
        const saved = savedWithLegacyGuide();
        const masthead = (saved.styling as Record<string, unknown>).masthead as Record<string, unknown>;
        masthead.menuSidebarMode = "toggle";
        delete (saved as Record<string, unknown>).guide;
        mockGmGetValue(saved);

        expect(loadSettings().guide.presentation).toBe("float");
    });

    it("newer visibility wins over an older menuSidebarMode", () => {
        const saved = savedWithLegacyGuide();
        const masthead = (saved.styling as Record<string, unknown>).masthead as Record<string, unknown>;
        masthead.menuSidebarMode = "standard";
        const guide = saved.guide as Record<string, unknown>;
        guide.visibility = "hide-forced";
        delete guide.surface;
        delete guide.presentation;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.surface).toBe("hidden");
        expect(result.guide.presentation).toBe("docked");
        expect((result.styling.masthead as unknown as Record<string, unknown>).menuSidebarMode).toBeUndefined();
    });
});

describe("guide v1 → v2 migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it.each([
        ["default", "standard", "docked"],
        ["hide-override", "drawer-only", "float"],
        ["float-in", "drawer-only", "float"],
        ["hide-forced", "hidden", "docked"],
    ])("visibility=%s → surface=%s, presentation=%s", (legacy, surface, presentation) => {
        const saved = savedWithLegacyGuide();
        const guide = saved.guide as Record<string, unknown>;
        guide.visibility = legacy;
        delete guide.surface;
        delete guide.presentation;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.surface).toBe(surface);
        expect(result.guide.presentation).toBe(presentation);
        expect((result.guide as unknown as Record<string, unknown>).visibility).toBeUndefined();
    });

    it("autoOpen → openOnStart", () => {
        const saved = savedWithLegacyGuide();
        const guide = saved.guide as Record<string, unknown>;
        guide.autoOpen = true;
        delete guide.openOnStart;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.openOnStart).toBe(true);
        expect((result.guide as unknown as Record<string, unknown>).autoOpen).toBeUndefined();
    });

    it("miniText → miniGuide.iconOnly (same semantics)", () => {
        const saved = savedWithLegacyGuide();
        const guide = saved.guide as Record<string, unknown>;
        guide.miniText = false;
        delete guide.miniGuide;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.miniGuide.iconOnly).toBe(false);
        expect((result.guide as unknown as Record<string, unknown>).miniText).toBeUndefined();
    });

    it("styling.masthead.hideHamburger → guide.launcher", () => {
        const saved = savedWithLegacyGuide();
        const masthead = (saved.styling as Record<string, unknown>).masthead as Record<string, unknown>;
        masthead.hideHamburger = true;
        delete (saved.guide as Record<string, unknown>).launcher;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.launcher).toBe("hidden");
        expect((result.styling.masthead as unknown as Record<string, unknown>).hideHamburger).toBeUndefined();
    });

    it("retires custom-shell as drawer-only and popup as float", () => {
        const saved = savedWithLegacyGuide();
        const guide = saved.guide as Record<string, unknown>;
        guide.surface = "custom-shell";
        guide.presentation = "popup";
        guide.shell = { blur: true };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.surface).toBe("drawer-only");
        expect(result.guide.presentation).toBe("float");
        expect((result.guide as unknown as Record<string, unknown>).shell).toBeUndefined();
    });

    it("preserves current-model values when they are already stored", () => {
        const saved = savedWithLegacyGuide();
        const guide = saved.guide as Record<string, unknown>;
        guide.surface = "drawer-only";
        guide.presentation = "float";
        guide.launcher = "native";
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.guide.surface).toBe("drawer-only");
        expect(result.guide.presentation).toBe("float");
        expect(result.guide.launcher).toBe("native");
    });

    it("repairs an all-hidden group map (empty guide / inert cards)", () => {
        const saved = savedWithLegacyGuide();
        const groups = (saved.guide as Record<string, unknown>).entries as Record<string, unknown>;
        (groups.groups as Record<string, unknown>).hidden = {
            main: true,
            subscriptions: true,
            myYouTube: true,
            moreFromYT: true,
            discover: true,
            system: true,
        };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(Object.values(result.guide.entries.groups.hidden)).not.toContain(true);
    });

    it("keeps a partial group selection", () => {
        const saved = savedWithLegacyGuide();
        const entries = (saved.guide as Record<string, unknown>).entries as Record<string, unknown>;
        (entries.groups as Record<string, unknown>).hidden = { main: true, system: false };
        mockGmGetValue(saved);

        expect(loadSettings().guide.entries.groups.hidden.main).toBe(true);
    });
});

describe("guide.width {mini,full} → GuideWidthPreset migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    function setWidth(saved: Record<string, unknown>, full: number): void {
        if (!saved.guide) saved.guide = {};
        (saved.guide as Record<string, unknown>).width = { mini: 0, full };
    }

    it.each([
        [0, "default"],
        [50, "compact"],
        [150, "compact"],
        [240, "large"],
    ])("full=%i → %s", (full, preset) => {
        const saved = savedWithLegacyGuide();
        delete (saved.guide as Record<string, unknown>).width;
        setWidth(saved, full);
        mockGmGetValue(saved);

        expect(loadSettings().guide.width).toBe(preset);
    });

    it("does not migrate when width is already a string preset", () => {
        const saved = savedWithLegacyGuide();
        mockGmGetValue(saved);
        expect(loadSettings().guide.width).toBe("large");
    });
});

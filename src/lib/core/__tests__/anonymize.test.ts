// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { generateAnonymizeCSS, applyAnonymize, isAnonymizeEnabled, setAnonymize, ANON_STYLE_ID } from "../anonymize";

/**
 * Tests for the anonymize layer — CSS generation + `<style>` mount/unmount in jsdom, plus the
 * state predicate and store-backed setter.
 *
 * Pure DOM assertions (no YouTube fixture needed): the module injects a `<style>` element by id,
 * so we only verify presence/absence and CSS content. Selector correctness against real YouTube
 * DOM is covered by the fixture-based manual smoke-test (dev-build), not here.
 *
 * ! generateAnonymizeCSS takes a blur argument (px). Images get 1.5x the text blur.
 * ! `anonymize.ts` reads `currentSettings` from the observer module and writes through the
 *   settings store — both are mocked so the two dependencies stay separable.
 */

const mocks = vi.hoisted(() => ({
    currentSettings: null as { system: { anonymize: boolean; anonymizeBlur?: number } } | null,
    setByPath: vi.fn(),
    save: vi.fn(),
}));

vi.mock("../observer", () => ({
    get currentSettings() {
        return mocks.currentSettings;
    },
}));
vi.mock("../../stores/settings.svelte", () => ({
    store: { setByPath: mocks.setByPath, save: mocks.save },
}));

describe("anonymize layer", () => {
    beforeEach(() => {
        document.getElementById(ANON_STYLE_ID)?.remove();
        mocks.currentSettings = null;
        mocks.setByPath.mockClear();
        mocks.save.mockClear();
    });

    describe("generateAnonymizeCSS", () => {
        it("emits blur rules for grid-item metadata + channel name + comment text", () => {
            const css = generateAnonymizeCSS(12);
            expect(css).toContain(".ytLockupViewModelMetadata");
            expect(css).toContain("ytd-channel-name");
            expect(css).toContain("ytd-comment-renderer #content-text");
        });

        it("emits blur rules for thumbnails + avatars + the video player", () => {
            const css = generateAnonymizeCSS(12);
            // * Thumbnails in grid items + watch recommendations.
            expect(css).toContain(".ytThumbnailViewModelImage");
            // * Avatars (grid items, masthead, comments).
            expect(css).toContain(".ytLockupMetadataViewModelAvatar");
            expect(css).toContain("#avatar yt-img-shadow");
            expect(css).toContain("ytd-comment-renderer yt-img-shadow");
            // * The watch-page video player frame.
            expect(css).toContain("#movie_player video");
        });

        it("applies 1.5x blur to images vs text", () => {
            const css = generateAnonymizeCSS(10);
            // * Text uses the raw blur value.
            expect(css).toContain("blur(10px)");
            // * Images use 1.5x = 15px.
            expect(css).toContain("blur(15px)");
        });

        it("scopes the masthead avatar via #avatar ancestor (not bare yt-img-shadow)", () => {
            const css = generateAnonymizeCSS(12);
            expect(css).toContain("#avatar yt-img-shadow");
            expect(css).not.toMatch(/^yt-img-shadow\s*\{/);
            expect(css).not.toMatch(/^\s*yt-img-shadow\s*\{/m);
        });

        it("all rules use !important", () => {
            const css = generateAnonymizeCSS(12);
            const lines = css.split("\n").filter((l) => l.trim());
            for (const line of lines) {
                expect(line).toContain("!important");
            }
        });

        it("returns empty string when blur <= 0", () => {
            expect(generateAnonymizeCSS(0)).toBe("");
            expect(generateAnonymizeCSS(-5)).toBe("");
        });

        // ! SEC regression: the blur is interpolated into a stylesheet — junk types must
        //   fall back to the default instead of emitting a `}` breakout or foreign rules.
        it("falls back to the default for a non-number blur (no stylesheet breakout)", () => {
            const css = generateAnonymizeCSS("4px}html{outline:10px solid red" as unknown as number);
            expect(css).not.toContain("html");
            expect(css).not.toContain("outline");
            expect(css).toContain("blur(4px)");
        });

        it("clamps an out-of-range blur to the catalog maximum", () => {
            const css = generateAnonymizeCSS(999999);
            expect(css).toContain("blur(50px)");
            expect(css).not.toContain("999999");
        });
    });

    describe("applyAnonymize", () => {
        it("mounts a <style> element when enabled", () => {
            applyAnonymize(true);
            const el = document.getElementById(ANON_STYLE_ID) as HTMLStyleElement | null;
            expect(el).not.toBeNull();
            expect(el!.tagName).toBe("STYLE");
            expect(el!.textContent).toContain("filter: blur");
        });

        it("updates the existing <style> when re-enabled (no duplicate)", () => {
            applyAnonymize(true);
            applyAnonymize(true);
            const els = document.querySelectorAll(`#${ANON_STYLE_ID}`);
            expect(els).toHaveLength(1);
        });

        it("removes the <style> element when disabled", () => {
            applyAnonymize(true);
            expect(document.getElementById(ANON_STYLE_ID)).not.toBeNull();
            applyAnonymize(false);
            expect(document.getElementById(ANON_STYLE_ID)).toBeNull();
        });

        it("is a no-op when disabled and no style is present", () => {
            expect(document.getElementById(ANON_STYLE_ID)).toBeNull();
            expect(() => applyAnonymize(false)).not.toThrow();
            expect(document.getElementById(ANON_STYLE_ID)).toBeNull();
        });

        it("can re-enable after disable (idempotent cycle)", () => {
            applyAnonymize(true);
            applyAnonymize(false);
            applyAnonymize(true);
            const el = document.getElementById(ANON_STYLE_ID);
            expect(el).not.toBeNull();
            expect(el!.textContent).toContain("filter: blur");
        });
    });

    describe("isAnonymizeEnabled", () => {
        it("mirrors the observer's live anonymize flag", () => {
            mocks.currentSettings = { system: { anonymize: true } };
            expect(isAnonymizeEnabled()).toBe(true);

            mocks.currentSettings = { system: { anonymize: false } };
            expect(isAnonymizeEnabled()).toBe(false);
        });

        it("is false while settings are not loaded", () => {
            mocks.currentSettings = null;
            expect(isAnonymizeEnabled()).toBe(false);
        });
    });

    describe("setAnonymize", () => {
        it("writes the store, persists immediately and applies the layer", () => {
            setAnonymize(true);

            expect(mocks.setByPath).toHaveBeenCalledWith("system.anonymize", true);
            expect(mocks.save).toHaveBeenCalledTimes(1);
            expect(document.getElementById(ANON_STYLE_ID)).not.toBeNull();

            setAnonymize(false);

            expect(mocks.setByPath).toHaveBeenLastCalledWith("system.anonymize", false);
            expect(mocks.save).toHaveBeenCalledTimes(2);
            expect(document.getElementById(ANON_STYLE_ID)).toBeNull();
        });
    });
});

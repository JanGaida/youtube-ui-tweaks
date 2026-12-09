// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";
import { CHIP_BAR_HEIGHT_MARKER, runHomeChips } from "../features/feed-chips";
import { CHIP_BAR_HEIGHT_PROP } from "../features/chip-layout";
import type { PageCtx } from "../page";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * Fixture test for the home chip-bar selector + height-sync contract against a REAL captured
 * home DOM (`home-chips` scene, gitignored capture).
 *
 * ! The capture runs in the pristine state (features suppressed), so it pins YouTube's native
 *   wrapper → chips structure — the structure the `fixed-overlay` stack rules and the measured
 *   height pass depend on. If the capture shows a different structure (no `#scroll-container`,
 *   `#chips` outside it, no chip elements), STOP and adapt the builder with the user — never guess.
 *
 * ! `loadFixture` loads only the captured DOM block, not the `<style id="fixture-computed">`
 *   block → no YouTube computed-style assertions here (`position:fixed` etc. are live-verified).
 *
 * * Fixtures are gitignored — the whole file is skipped on a fresh clone/CI.
 */
const ctx: PageCtx = (() => {
    const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
    settings.feedChips.enabled = true;
    settings.feedChips.layout = "stack";
    return { page: "home", locale: "de", settings };
})();

describe.skipIf(!fixtureExists("home-chips"))("feed-chips fixture (home-chips.fixture.html)", () => {
    beforeEach(() => {
        document.head.innerHTML = "";
        loadFixture("home-chips");
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("captures the bar → #chips-wrapper → #chips-content → #scroll-container → #chips chain", () => {
        const bar = document.querySelector("ytd-feed-filter-chip-bar-renderer");
        expect(bar, "ytd-feed-filter-chip-bar-renderer").not.toBeNull();

        const wrapper = bar?.querySelector("#chips-wrapper");
        const content = wrapper?.querySelector("#chips-content");
        const scroll = content?.querySelector("#scroll-container");
        // * Direct-child check: the `fixed-overlay` stack rule wraps `#chips` itself, so the row
        //   must be a direct child of the scroll container (otherwise the rule must be re-scoped).
        const chips = scroll ? Array.from(scroll.children).find((el) => el.id === "chips") : undefined;

        expect(wrapper, "#chips-wrapper").not.toBeNull();
        expect(content, "#chips-content").not.toBeNull();
        expect(scroll, "#scroll-container").not.toBeNull();
        expect(chips, "#scroll-container > #chips").toBeDefined();
        expect(chips?.querySelector("yt-chip-cloud-chip-renderer"), "#chips contains chips").not.toBeNull();
    });

    it("captures the chip surfaces and both carousel arrows", () => {
        const bar = document.querySelector("ytd-feed-filter-chip-bar-renderer");
        expect(bar?.querySelectorAll("yt-chip-cloud-chip-renderer").length ?? 0).toBeGreaterThan(0);
        expect(bar?.querySelector("#left-arrow"), "#left-arrow").not.toBeNull();
        expect(bar?.querySelector("#right-arrow"), "#right-arrow").not.toBeNull();
    });

    it("reserves the measured wrapper height on the captured bar", () => {
        const bar = document.querySelector<HTMLElement>("ytd-feed-filter-chip-bar-renderer");
        const wrapper = bar?.querySelector<HTMLElement>("#chips-wrapper");
        expect(bar).not.toBeNull();
        expect(wrapper).not.toBeNull();
        if (!bar || !wrapper) return;

        vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
            x: 0,
            y: 56,
            width: 1000,
            height: 72,
            top: 56,
            left: 0,
            right: 1000,
            bottom: 128,
            toJSON: () => ({}),
        } as DOMRect);

        runHomeChips(ctx);

        expect(bar.style.getPropertyValue(CHIP_BAR_HEIGHT_PROP)).toBe("72px");
        expect(bar.getAttribute(CHIP_BAR_HEIGHT_MARKER)).toBe("72");
    });
});

// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { dimWatchedFeature, restoreDimWatched } from "../features/dim-watched";
import type { Settings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";

/**
 * Fixture test for the dim-watched progress quantization against a REAL captured YouTube
 * subscriptions-grid DOM (watched progress bars present, various percentages).
 *
 * ! No fixed percentage list: the watched items in the feed change on every recapture. The test
 *   derives the expected bucket from each item's actual inline `width: NN%` and asserts the DOM
 *   pass against the documented downward quantization.
 *
 * * DOM-Fixture: __fixtures__/subscriptions-grid-item.fixture.html (de)
 *   Selector .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment → light DOM.
 *   Shadow-DOM boundary: none for these selectors.
 */

type ProgressSteps = NonNullable<Settings["dimWatched"]["progressSteps"]>;

/** Sets dimWatched settings with the given progressSteps and runs the DOM pass. */
function runDim(settings: Settings): void {
    dimWatchedFeature.pages.home!.run!({ page: "home", locale: "de", settings } as never);
}

/** All grid items that carry a progress overlay, with their parsed progress percentage. */
function watchedItems(): { item: HTMLElement; width: number }[] {
    return Array.from(document.querySelectorAll<HTMLElement>("ytd-rich-item-renderer"))
        .map((item) => {
            const segment = item.querySelector<HTMLElement>(
                ".ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment",
            );
            if (!segment) return null;
            const width = Number.parseFloat(segment.style.width);
            return Number.isFinite(width) ? { item, width } : null;
        })
        .filter((entry): entry is { item: HTMLElement; width: number } => entry !== null);
}

/**
 * Expected marker per the documented downward quantization.
 *
 * * Below the first step the item stays UNMARKED (null) — not "skip" — so a later progress
 *   update is re-evaluated on the next pass (KOR-1).
 */
function expectedMarker(width: number, steps: ProgressSteps): string | null {
    if (steps <= 1) return "dimmed-100";
    const step = 100 / steps;
    if (width >= 100) return "dimmed-100";
    if (width < step) return null;
    return `dimmed-${Math.floor(Math.floor(width / step + 1e-6) * step)}`;
}

/** Runs the pass and asserts the marker of every watched item matches the quantization. */
function expectQuantized(steps: ProgressSteps): void {
    restoreDimWatched();
    const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
    settings.dimWatched.brightness = "medium";
    settings.dimWatched.progressSteps = steps;
    runDim(settings);

    const items = watchedItems();
    expect(items.length).toBeGreaterThan(0);
    for (const { item, width } of items) {
        expect(item.getAttribute("data-yt-tweaks-dim"), `width ${width}%`).toBe(expectedMarker(width, steps));
    }
}

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("subscriptions-grid-item"))("dim-watched progress quantization fixture", () => {
    // ! The cold load of the large subscriptions fixture exceeds the 5 s default under load.
    it("fixture contains watched items with progress bars", { timeout: 15_000 }, () => {
        loadFixture("subscriptions-grid-item");
        expect(watchedItems().length).toBeGreaterThan(0);
    });

    it("steps=1 marks every watched item dimmed-100 (no graduation, legacy full veil)", () => {
        loadFixture("subscriptions-grid-item");
        expectQuantized(1);
        for (const { item } of watchedItems()) {
            expect(item.getAttribute("data-yt-tweaks-dim")).toBe("dimmed-100");
        }
    });

    it.each([2, 3, 4] as ProgressSteps[])("steps=%s quantizes every watched item downward", (steps) => {
        loadFixture("subscriptions-grid-item");
        expectQuantized(steps);
    });

    it("DOM pass is idempotent (marker set once, re-run does not re-evaluate)", () => {
        loadFixture("subscriptions-grid-item");
        restoreDimWatched();
        const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
        settings.dimWatched.brightness = "medium";
        settings.dimWatched.progressSteps = 4;
        runDim(settings);

        const target = watchedItems().find((entry) => entry.width >= 25);
        expect(target, "fixture must contain a watched item above the first step").toBeDefined();
        const first = target!.item.getAttribute("data-yt-tweaks-dim");

        // * Second run without restore — markers unchanged (idempotent via marker attribute).
        runDim(settings);
        expect(target!.item.getAttribute("data-yt-tweaks-dim")).toBe(first);
    });

    it("no-op when brightness is off (no markers set)", () => {
        loadFixture("subscriptions-grid-item");
        restoreDimWatched();
        const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
        settings.dimWatched.brightness = "off";
        runDim(settings);

        for (const { item } of watchedItems()) {
            expect(item.getAttribute("data-yt-tweaks-dim")).toBeNull();
        }
    });
});

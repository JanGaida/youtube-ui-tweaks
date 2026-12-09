// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";

/**
 * Fixture test for the history chip-bar selector contract against a REAL captured history DOM
 * (`history-chips` scene, gitignored capture, 2026-11-28).
 *
 * ! The capture runs in the pristine state (features suppressed), so it pins YouTube's native
 *   view-model chip bar: `chip-bar-view-model` → `.ytChipBarViewModelChipBarScrollContainer` →
 *   `chip-view-model` → `.ytChipShapeChip`. The older `yt-chip-cloud-chip-renderer` /
 *   `ytd-feed-filter-chip-bar-renderer` / `yt-chip-cloud-renderer` guesses match NOTHING here —
 *   that mismatch silently disabled all four history options (reported 2026-11-28). If a future
 *   capture shows a different structure, STOP and adapt the feature with the user — never guess.
 *
 * * Fixtures are gitignored — the whole file is skipped on a fresh clone/CI.
 */
describe.skipIf(!fixtureExists("history-chips"))("history-chips fixture (history-chips.fixture.html)", () => {
    let meta: ReturnType<typeof loadFixture>["meta"];

    beforeEach(() => {
        document.head.innerHTML = "";
        ({ meta } = loadFixture("history-chips"));
    });

    it("captures the history page and its view-model chip bar", () => {
        expect(meta.url).toContain("/feed/history");
        expect(document.querySelector("chip-bar-view-model"), "chip-bar-view-model").not.toBeNull();
    });

    it("captures the bar → scroll-container → chip → surface chain", () => {
        const bar = document.querySelector("chip-bar-view-model");
        const row = bar?.querySelector(".ytChipBarViewModelChipBarScrollContainer");
        expect(row, ".ytChipBarViewModelChipBarScrollContainer").not.toBeNull();

        const chip = row?.querySelector("chip-view-model");
        expect(chip, "chip-view-model").not.toBeNull();
        expect(chip?.querySelector(".ytChipShapeChip"), ".ytChipShapeChip").not.toBeNull();
        expect(document.querySelectorAll(".ytChipShapeChip").length).toBeGreaterThan(1);
    });

    it("pins the active + inactive surface classes", () => {
        const surfaces = Array.from(document.querySelectorAll(".ytChipShapeChip"));
        expect(surfaces.some((surface) => surface.classList.contains("ytChipShapeActive"))).toBe(true);
        expect(surfaces.some((surface) => surface.classList.contains("ytChipShapeInactive"))).toBe(true);
    });

    it("matches the emitted active/inactive/size selectors", () => {
        expect(
            document.querySelectorAll("chip-bar-view-model chip-view-model .ytChipShapeChip.ytChipShapeActive").length,
        ).toBeGreaterThan(0);
        expect(
            document.querySelectorAll("chip-bar-view-model chip-view-model .ytChipShapeChip.ytChipShapeInactive")
                .length,
        ).toBeGreaterThan(0);
        expect(
            document.querySelectorAll("chip-bar-view-model chip-view-model .ytChipShapeChip").length,
        ).toBeGreaterThan(0);
    });

    it("matches the emitted stack + hide selectors", () => {
        expect(document.querySelectorAll("chip-bar-view-model .ytChipBarViewModelChipBarScrollContainer").length).toBe(
            1,
        );
        expect(document.querySelectorAll("chip-bar-view-model").length).toBe(1);
    });

    it("documents that the old chip-cloud selectors match nothing", () => {
        // * The root cause of the 2026-11-28 report: the history bar is not these renderers.
        expect(document.querySelector("yt-chip-cloud-chip-renderer")).toBeNull();
        expect(document.querySelector("yt-chip-cloud-renderer")).toBeNull();
        expect(document.querySelector("ytd-feed-filter-chip-bar-renderer")).toBeNull();
    });
});

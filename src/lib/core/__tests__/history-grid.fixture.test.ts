// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";

/**
 * Fixture test for the history-grid selector contract against a REAL captured history DOM
 * (`history-list` scene, gitignored capture).
 *
 * ! The capture runs in the pristine state (features suppressed), so it pins YouTube's native
 *   history section/row structure — the structure the grid container and the card reflow depend
 *   on. If the capture shows a different structure, STOP and adapt `history-grid.ts` with the
 *   user — never guess.
 *
 * * Fixtures are gitignored — the whole file is skipped on a fresh clone/CI.
 */
describe.skipIf(!fixtureExists("history-list"))("history-grid fixture (history-list.fixture.html)", () => {
    beforeEach(() => {
        document.head.innerHTML = "";
        loadFixture("history-list");
    });

    it("captures the history browse page with day sections", () => {
        expect(document.querySelector('ytd-browse[page-subtype="history"]'), "history browse").not.toBeNull();
        const containers = document.querySelectorAll("ytd-item-section-renderer > #contents");
        expect(containers.length, "day-section item container").toBeGreaterThan(0);
    });

    it("captures entry hosts that can occupy a grid cell", () => {
        const items = document.querySelectorAll(
            'ytd-browse[page-subtype="history"] ytd-video-renderer, ytd-browse[page-subtype="history"] yt-lockup-view-model',
        );
        expect(items.length, "history entry host").toBeGreaterThan(0);
    });

    it("pins the classic row internals when ytd-video-renderer is present", () => {
        const rows = document.querySelectorAll('ytd-browse[page-subtype="history"] ytd-video-renderer');
        if (rows.length === 0) return;
        const row = rows[0]!;
        expect(row.querySelector("#dismissible"), "#dismissible").not.toBeNull();
        expect(row.querySelector("#thumbnail"), "#thumbnail").not.toBeNull();
        expect(row.querySelector("#details"), "#details").not.toBeNull();
    });

    it("pins the lockup card fallback when a lockup host is present", () => {
        const host = document.querySelector('ytd-browse[page-subtype="history"] .ytLockupViewModelHost');
        if (!host) return;
        expect(
            host.querySelector(".ytThumbnailViewModelHost, .ytLockupViewModelContentImage"),
            "lockup image host",
        ).not.toBeNull();
    });

    it("pins the two-column host and its content column when captured", () => {
        const host = document.querySelector(
            'ytd-browse[page-subtype="history"] ytd-two-column-browse-results-renderer',
        );
        if (!host) return;
        expect(host.querySelector("#primary"), "#primary").not.toBeNull();
        // * #secondary only renders above YouTube's own breakpoint — a narrow capture may omit it.
    });
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";
import { HISTORY_SHORTS_ITEM, HISTORY_SHORTS_SHELF, historyShortsCss } from "../features/history-grid";

/**
 * Fixture test for the history Shorts-visibility contract against a REAL captured history DOM
 * (`history-shorts` scene, gitignored capture).
 *
 * ! The capture runs in the pristine state (features suppressed), so it pins YouTube's native
 *   history Shorts structure. If the capture shows a different shelf/host, STOP and adapt
 *   `history-grid.ts` with the user — never guess.
 *
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rules are string-asserted and
 *   the :has() subtree relation is verified via the equivalent non-:has() selectors.
 *
 * * Fixtures are gitignored — the whole file is skipped on a fresh clone/CI.
 */
describe.skipIf(!fixtureExists("history-shorts"))("history-shorts fixture", () => {
    beforeEach(() => {
        document.head.innerHTML = "";
        loadFixture("history-shorts");
    });

    it("captures the history browse page with a Shorts reel shelf", () => {
        expect(document.querySelector('ytd-browse[page-subtype="history"]'), "history browse").not.toBeNull();
        expect(
            document.querySelector('ytd-browse[page-subtype="history"] ytd-item-section-renderer > #contents'),
            "day-section item container",
        ).not.toBeNull();
        expect(document.querySelector("ytd-reel-shelf-renderer"), "Shorts reel shelf").not.toBeNull();
    });

    it("pins the shelf as a direct child of the day-section contents", () => {
        const shelf = document.querySelector('ytd-browse[page-subtype="history"] ytd-reel-shelf-renderer')!;
        expect(shelf.parentElement?.id, "shelf parent id").toBe("contents");
        expect(shelf.parentElement?.parentElement?.tagName.toLowerCase()).toBe("ytd-item-section-renderer");
    });

    it("carries the /shorts/ href marker the hide rule matches on", () => {
        expect(document.querySelectorAll('ytd-reel-shelf-renderer a[href*="/shorts/"]').length).toBeGreaterThan(0);
        // * The anchor the CSS rule :has() matches on — inside the shelf.
        const shelf = document.querySelector("ytd-reel-shelf-renderer")!;
        expect(shelf.querySelector('a[href*="/shorts/"]'), "shorts endpoint").not.toBeNull();
    });

    it("emits the shelf and standalone-item hide rules", () => {
        const rules = historyShortsCss({ hideShorts: true }).join("\n");
        expect(rules).toContain(HISTORY_SHORTS_SHELF);
        expect(rules).toContain(HISTORY_SHORTS_ITEM);
        expect(rules).toContain("display: none !important");
    });

    it("does not hide regular video rows (no /shorts/ anchor inside them)", () => {
        const rows = document.querySelectorAll('ytd-browse[page-subtype="history"] ytd-video-renderer');
        for (const row of rows) {
            expect(row.querySelector('a[href*="/shorts/"]'), "regular row must not carry a shorts anchor").toBeNull();
        }
    });
});

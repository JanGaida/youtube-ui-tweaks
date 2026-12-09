// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
    HYPE_ICON_CLASS,
    HYPE_ICON_SELECTOR,
    HYPE_MARKER_ATTR,
    normalizeHypeBadgeSettings,
    processHypeBadge,
    restoreHypeBadge,
} from "../hype-badge";
import { AUTO_SYNC_ICON_SELECTOR } from "../badge";
import { getDurationChip } from "../duration-chip";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { fixtureExists, loadFixture } from "./fixture-harness";

/**
 * Fixture-based guards for the hype-ranking badge against real captured YouTube DOM.
 *
 * * Both fixtures already contain a hype badge (2026-08 capture, 12px star glyph), so no
 *   new capture is needed. Fixtures are gitignored → the suite skips on a fresh clone/CI.
 */

/** Builds settings for one mode. */
function settingsFor(mode: "standard" | "hidden" | "integrated"): Settings {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.hypeBadge.mode = mode;
    return settings;
}

/** Unique metadata rows that host a native hype glyph. */
function hypeRows(): HTMLElement[] {
    const rows = new Set<HTMLElement>();
    document.querySelectorAll<Element>(HYPE_ICON_SELECTOR).forEach((glyph) => {
        const row = glyph.closest<HTMLElement>(".ytContentMetadataViewModelMetadataRow");
        if (row) rows.add(row);
    });
    return [...rows];
}

/** Unique metadata rows that host the auto-sync glyph (must never be touched here). */
function autoSyncRows(): HTMLElement[] {
    const rows = new Set<HTMLElement>();
    document.querySelectorAll<Element>(AUTO_SYNC_ICON_SELECTOR).forEach((glyph) => {
        const row = glyph.closest<HTMLElement>(".ytContentMetadataViewModelMetadataRow");
        if (row) rows.add(row);
    });
    return [...rows];
}

for (const name of ["channel-grid-item", "member-only-badge"] as const) {
    describe.skipIf(!fixtureExists(name))(`hype-badge on ${name}`, () => {
        beforeEach(() => {
            loadFixture(name);
        });

        afterEach(() => {
            restoreHypeBadge();
            document.body.innerHTML = "";
        });

        it("finds the hype badge in the captured DOM (glyph-based)", () => {
            expect(document.querySelectorAll(HYPE_ICON_SELECTOR).length).toBeGreaterThan(0);
            expect(hypeRows().length).toBeGreaterThan(0);
            for (const row of hypeRows()) {
                expect(row.querySelector(".ytBadgeShapeText")!.textContent).toContain("Hype-Ranking");
            }
        });

        it("assumes one badge host per hype row (row-level hide is safe)", () => {
            for (const row of hypeRows()) {
                expect(row.querySelectorAll(".ytContentMetadataViewModelBadge").length).toBe(1);
            }
        });

        it("hidden: marks only hype rows, never the auto-sync row", () => {
            const hype = hypeRows();
            const sync = autoSyncRows();

            processHypeBadge(settingsFor("hidden"));

            expect(document.querySelectorAll(`[${HYPE_MARKER_ATTR}="hidden"]`).length).toBe(hype.length);
            for (const row of hype) {
                expect(row.style.getPropertyValue("display")).toBe("none");
                expect(row.style.getPropertyPriority("display")).toBe("important");
            }
            for (const row of sync) {
                expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
                expect(row.style.getPropertyValue("display")).toBe("");
            }
        });

        it("integrated: one icon per hype item that has a numeric duration, rows hidden", () => {
            const hype = hypeRows();
            const expected = hype.filter((row) => getDurationChip(row) !== null).length;

            processHypeBadge(settingsFor("integrated"));

            const clones = document.querySelectorAll<HTMLElement>(`.${HYPE_ICON_CLASS}`);
            expect(clones.length).toBe(expected);
            expect(clones.length).toBeGreaterThan(0);

            for (const clone of clones) {
                const chip = clone.closest("yt-thumbnail-bottom-overlay-view-model badge-shape");
                expect(chip).not.toBeNull();
                expect(clone.nextElementSibling).toBe(chip!.querySelector(".ytBadgeShapeText"));
            }

            // * Rows without a chip (LIVE / lazy overlay) stay visible and unmarked.
            for (const row of hype) {
                if (getDurationChip(row) === null) {
                    expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
                    expect(row.style.getPropertyValue("display")).toBe("");
                }
            }
        });

        it("restore brings every hype row back and removes the icons", () => {
            const hype = hypeRows();
            processHypeBadge(settingsFor("integrated"));
            restoreHypeBadge();

            expect(document.querySelectorAll(`[${HYPE_MARKER_ATTR}]`).length).toBe(0);
            expect(document.querySelectorAll(`.${HYPE_ICON_CLASS}`).length).toBe(0);
            for (const row of hype) {
                expect(row.style.getPropertyValue("display")).toBe("");
            }
        });
    });
}

describe("hype-badge fixture normalization", () => {
    it("keeps junk imports inert (standard mode)", () => {
        expect(normalizeHypeBadgeSettings({ mode: "nope" })).toEqual({ mode: "standard" });
    });
});

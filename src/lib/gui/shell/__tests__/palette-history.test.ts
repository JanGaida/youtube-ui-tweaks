import { describe, expect, it } from "vitest";
import { PALETTE_HISTORY_MAX, type PaletteHistoryEntry } from "../../../core/settings";
import { historyKey, recordVisit, toMostUsed, toRecent } from "../palette-history";

/** Builds a video-item history entry for the ranking tests. */
function entry(secId: string, lastVisit: number, count: number): PaletteHistoryEntry {
    return { catId: "video-item", secId, lastVisit, count };
}

describe("recordVisit", () => {
    it("inserts a new section at the front with count 1", () => {
        const result = recordVisit([], "watch-page", "watch-layout", 100);
        expect(result).toEqual([{ catId: "watch-page", secId: "watch-layout", lastVisit: 100, count: 1 }]);
    });

    it("increments an existing section and moves it to the front", () => {
        const result = recordVisit([entry("views", 100, 2), entry("date", 90, 1)], "video-item", "views", 200);
        expect(result).toEqual([entry("views", 200, 3), entry("date", 90, 1)]);
    });

    it("caps the list by dropping the oldest entries", () => {
        const existing = Array.from({ length: PALETTE_HISTORY_MAX }, (_, index) => entry(`s${index}`, index, 1));
        const result = recordVisit(existing, "video-item", "fresh", 5000);
        expect(result).toHaveLength(PALETTE_HISTORY_MAX);
        expect(result[0].secId).toBe("fresh");
        expect(result.some((item) => item.secId === "s0")).toBe(false);
    });
});

describe("toRecent", () => {
    it("returns the newest three sections", () => {
        const history = [entry("a", 300, 1), entry("b", 200, 1), entry("c", 100, 1), entry("d", 50, 1)];
        expect(toRecent(history).map((item) => item.secId)).toEqual(["a", "b", "c"]);
    });
});

describe("toMostUsed", () => {
    it("ranks by count, breaks ties by last visit and excludes the recent keys", () => {
        const history = [entry("a", 100, 2), entry("b", 300, 5), entry("c", 200, 2), entry("d", 50, 9)];
        const used = toMostUsed(history, new Set([historyKey("video-item", "d")]));
        expect(used.map((item) => item.secId)).toEqual(["b", "c", "a"]);
    });

    it("never returns more than three entries", () => {
        const history = Array.from({ length: 8 }, (_, index) => entry(`s${index}`, index, index + 1));
        expect(toMostUsed(history, new Set())).toHaveLength(3);
    });
});

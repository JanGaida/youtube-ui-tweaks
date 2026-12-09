import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { countChanges } from "../settings-diff";

describe("countChanges", () => {
    it("reports no changes for identical settings", () => {
        expect(countChanges(DEFAULT_SETTINGS, structuredClone(DEFAULT_SETTINGS))).toBe(0);
    });

    it("counts one changed field as one change", () => {
        const current = structuredClone(DEFAULT_SETTINGS) as Settings;
        current.styling.titleMaxLines = "2";
        expect(countChanges(DEFAULT_SETTINGS, current)).toBe(1);
    });

    it("counts an array replacement as one change", () => {
        const current = structuredClone(DEFAULT_SETTINGS) as Settings;
        current.guide.entries.order = [...current.guide.entries.order].reverse();
        expect(countChanges(DEFAULT_SETTINGS, current)).toBe(1);
    });

    it("counts a newly set dynamic map entry as one change", () => {
        const current = structuredClone(DEFAULT_SETTINGS) as Settings;
        current.guide.entries.hidden.home = true as never;
        expect(countChanges(DEFAULT_SETTINGS, current)).toBe(1);
    });

    it("counts every leaf of an added or removed subtree", () => {
        const saved = { a: { x: 1, y: 2 } } as unknown as Settings;
        const current = {} as unknown as Settings;
        expect(countChanges(saved, current)).toBe(2);
        expect(countChanges(current, saved)).toBe(2);
    });

    it("counts multiple independent edits", () => {
        const current = structuredClone(DEFAULT_SETTINGS) as Settings;
        current.styling.titleMaxLines = "2";
        current.dimWatched.brightness = "strong" as never;
        expect(countChanges(DEFAULT_SETTINGS, current)).toBe(2);
    });
});

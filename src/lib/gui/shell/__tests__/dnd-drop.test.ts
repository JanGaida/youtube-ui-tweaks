import { describe, expect, it } from "vitest";
import { AUTO_SCROLL_EDGE, AUTO_SCROLL_MAX, autoScrollSpeed, clampInsertion, resolveInsertion } from "../dnd-drop";

describe("resolveInsertion", () => {
    const slots = [
        { top: 0, height: 60 },
        { top: 66, height: 60 },
        { top: 132, height: 60 },
    ];

    it("inserts before the first row above its midpoint", () => {
        expect(resolveInsertion(slots, 0, null)).toBe(0);
        expect(resolveInsertion(slots, 29, null)).toBe(0);
    });

    it("counts the row whose midpoint the pointer reached", () => {
        expect(resolveInsertion(slots, 30, null)).toBe(1);
        expect(resolveInsertion(slots, 96, null)).toBe(2);
        expect(resolveInsertion(slots, 162, null)).toBe(3);
        expect(resolveInsertion(slots, 500, null)).toBe(3);
    });

    it("keeps the current index inside the hysteresis band when moving down", () => {
        expect(resolveInsertion(slots, 97, 1)).toBe(1);
        expect(resolveInsertion(slots, 99, 1)).toBe(1);
        expect(resolveInsertion(slots, 101, 1)).toBe(2);
    });

    it("keeps the current index inside the hysteresis band when moving up", () => {
        expect(resolveInsertion(slots, 95, 2)).toBe(2);
        expect(resolveInsertion(slots, 93, 2)).toBe(2);
        expect(resolveInsertion(slots, 91, 2)).toBe(1);
    });

    it("ignores the dead band when hysteresis is disabled", () => {
        expect(resolveInsertion(slots, 97, 1, 0)).toBe(2);
    });
});

describe("clampInsertion", () => {
    it("clamps to the remaining-row range", () => {
        expect(clampInsertion(-2, 5)).toBe(0);
        expect(clampInsertion(2, 5)).toBe(2);
        expect(clampInsertion(7, 5)).toBe(5);
        expect(clampInsertion(2.9, 5)).toBe(2);
    });

    it("handles empty and invalid input", () => {
        expect(clampInsertion(3, 0)).toBe(0);
        expect(clampInsertion(Number.NaN, 5)).toBe(0);
    });
});

describe("autoScrollSpeed", () => {
    it("returns 0 outside the edge band", () => {
        expect(autoScrollSpeed(AUTO_SCROLL_EDGE)).toBe(0);
        expect(autoScrollSpeed(AUTO_SCROLL_EDGE + 100)).toBe(0);
    });

    it("caps at the maximum step at the edge and outside the container", () => {
        expect(autoScrollSpeed(0)).toBe(AUTO_SCROLL_MAX);
        expect(autoScrollSpeed(-20)).toBe(AUTO_SCROLL_MAX);
    });

    it("scales linearly with proximity and never drops below the floor", () => {
        expect(autoScrollSpeed(AUTO_SCROLL_EDGE / 2)).toBe(Math.ceil(AUTO_SCROLL_MAX / 2));
        expect(autoScrollSpeed(AUTO_SCROLL_EDGE - 1)).toBe(2);
    });

    it("handles invalid inputs without scrolling", () => {
        expect(autoScrollSpeed(Number.NaN)).toBe(0);
        expect(autoScrollSpeed(10, 0)).toBe(0);
        expect(autoScrollSpeed(10, AUTO_SCROLL_EDGE, 0)).toBe(0);
    });
});

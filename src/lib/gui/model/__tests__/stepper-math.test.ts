import { describe, expect, it } from "vitest";
import { clampToRange, roundToStep, stepPrecision } from "../stepper-math";
import { convertUnitValue } from "../stepper-units";

describe("stepper math", () => {
    it("derives the decimal precision from the step", () => {
        expect(stepPrecision(1)).toBe(0);
        expect(stepPrecision(0.1)).toBe(1);
        expect(stepPrecision(0.05)).toBe(2);
        expect(stepPrecision(0.001)).toBe(3);
        expect(stepPrecision(0)).toBe(0);
    });

    it("rounds repeated 0.1 steps without float drift", () => {
        let value = 0;
        for (let i = 0; i < 3; i++) value = roundToStep(value + 0.1, 0.1);
        expect(value).toBe(0.3);
    });

    it("keeps 0.05 steps clean in both directions", () => {
        expect(roundToStep(0.25 + 0.05, 0.05)).toBe(0.3);
        expect(roundToStep(0.3 - 0.05, 0.05)).toBe(0.25);
    });

    it("leaves integer steps untouched", () => {
        expect(roundToStep(30 + 1, 1)).toBe(31);
    });

    it("keeps a converted storage-unit value inside the display range", () => {
        // * scrollToast.sizeCustom is bounded 1..96 in the ACTIVE unit. 96vw converts to
        //   1843.2px at a 1920px viewport and must be clamped before it is stored.
        const converted = convertUnitValue(96, "vw", "px", 1920);
        expect(converted).toBe(1843.2);
        expect(clampToRange(converted, 1, 96)).toBe(96);
        // * A value already inside the range passes through unchanged (valid settings).
        expect(clampToRange(32, 1, 96)).toBe(32);
    });

    it("clamps only the lower bound when max is unbounded", () => {
        expect(clampToRange(-5, 0, Number.POSITIVE_INFINITY)).toBe(0);
        expect(clampToRange(402, 0, Number.POSITIVE_INFINITY)).toBe(402);
    });

    it("passes non-finite values through", () => {
        expect(clampToRange(Number.NaN, 0, 100)).toBeNaN();
    });
});

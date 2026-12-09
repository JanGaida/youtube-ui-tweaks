import { describe, expect, it } from "vitest";
import {
    convertUnitValue,
    REM_PX_ALTERNATIVE,
    resolveStepperUnit,
    scaleStepperRange,
    toCanonicalValue,
    toDisplayValue,
} from "../stepper-units";

describe("stepper units", () => {
    it("falls back to the canonical unit when no alternative matches", () => {
        expect(resolveStepperUnit("rem", REM_PX_ALTERNATIVE, undefined)).toEqual({ unit: "rem", factor: 1 });
        expect(resolveStepperUnit("rem", REM_PX_ALTERNATIVE, "em")).toEqual({ unit: "rem", factor: 1 });
        expect(resolveStepperUnit("rem", REM_PX_ALTERNATIVE, 10)).toEqual({ unit: "rem", factor: 1 });
        expect(resolveStepperUnit("vw", undefined, "px")).toEqual({ unit: "vw", factor: 1 });
    });

    it("resolves the px alternative for the spacing fields", () => {
        expect(resolveStepperUnit("rem", REM_PX_ALTERNATIVE, "px")).toEqual({ unit: "px", factor: 10 });
    });

    it("converts rem to px without float drift", () => {
        expect(toDisplayValue(0.3, 10)).toBe(3);
        expect(toDisplayValue(1.25, 10)).toBe(12.5);
        expect(toDisplayValue(0.05, 10)).toBe(0.5);
        expect(toCanonicalValue(3, 10)).toBe(0.3);
        expect(toCanonicalValue(12.5, 10)).toBe(1.25);
        expect(toCanonicalValue(0.5, 10)).toBe(0.05);
    });

    it("keeps identity conversions exact", () => {
        expect(toDisplayValue(36, 1)).toBe(36);
        expect(toCanonicalValue(36, 1)).toBe(36);
    });

    it("scales the stepper range into display units", () => {
        expect(scaleStepperRange(0, 5, 0.1, 10)).toEqual({ min: 0, max: 50, step: 1 });
        expect(scaleStepperRange(0, 2, 0.05, 10)).toEqual({ min: 0, max: 20, step: 0.5 });
        expect(scaleStepperRange(20, 80, 1, 1)).toEqual({ min: 20, max: 80, step: 1 });
    });
});

describe("storage-unit conversion", () => {
    it("converts px ↔ rem with YouTube's 10 px root", () => {
        expect(convertUnitValue(402, "px", "rem", 1920)).toBe(40.2);
        expect(convertUnitValue(40.2, "rem", "px", 1920)).toBe(402);
    });

    it("converts px ↔ vw with the supplied viewport width", () => {
        expect(convertUnitValue(402, "px", "vw", 1920)).toBe(20.9375);
        expect(convertUnitValue(20.9375, "vw", "px", 1920)).toBe(402);
        expect(convertUnitValue(402, "px", "vw", 1280)).toBe(31.40625);
    });

    it("converts rem ↔ vw through px", () => {
        expect(convertUnitValue(40.2, "rem", "vw", 1920)).toBe(20.9375);
        expect(convertUnitValue(20.9375, "vw", "rem", 1920)).toBe(40.2);
    });

    it("keeps the value for identity/unknown units and invalid viewports", () => {
        expect(convertUnitValue(402, "px", "px", 1920)).toBe(402);
        expect(convertUnitValue(402, "px", "em", 1920)).toBe(402);
        expect(convertUnitValue(402, "px", "vw", 0)).toBe(402);
        expect(convertUnitValue(Number.NaN, "px", "rem", 1920)).toBeNaN();
    });

    it("rounds converted values to six decimals", () => {
        expect(convertUnitValue(1, "px", "vw", 300)).toBe(0.333333);
        expect(convertUnitValue(0.333333, "vw", "px", 300)).toBe(0.999999);
    });
});

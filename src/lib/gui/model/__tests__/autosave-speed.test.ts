import { describe, it, expect } from "vitest";
import { AUTOSAVE_SPEEDS, nearestAutosaveSpeed, nextAutosaveDelay } from "../autosave-speed";

/**
 * Pure mapping between the persisted `gui.autosaveDelayMs` and the three canonical speed steps.
 */
describe("autosave speed mapping", () => {
    it("exposes the canonical steps in cycle order", () => {
        expect(AUTOSAVE_SPEEDS.map((step) => step.ms)).toEqual([1000, 2000, 5000]);
    });

    it("maps exact steps to themselves", () => {
        expect(nearestAutosaveSpeed(1000).id).toBe("fast");
        expect(nearestAutosaveSpeed(2000).id).toBe("normal");
        expect(nearestAutosaveSpeed(5000).id).toBe("slow");
    });

    it("maps custom values to the nearest step (ties round up to the calmer step)", () => {
        expect(nearestAutosaveSpeed(900).id).toBe("fast");
        expect(nearestAutosaveSpeed(1500).id).toBe("normal");
        expect(nearestAutosaveSpeed(3500).id).toBe("slow");
    });

    it("maps junk to normal", () => {
        expect(nearestAutosaveSpeed(undefined).id).toBe("normal");
        expect(nearestAutosaveSpeed("3000").id).toBe("normal");
        expect(nearestAutosaveSpeed(Number.NaN).id).toBe("normal");
    });

    it("advances fast → normal → slow → fast, starting from the nearest step", () => {
        expect(nextAutosaveDelay(1000)).toBe(2000);
        expect(nextAutosaveDelay(2000)).toBe(5000);
        expect(nextAutosaveDelay(5000)).toBe(1000);
        expect(nextAutosaveDelay(1500)).toBe(5000);
    });
});

import { describe, expect, it } from "vitest";
import { formatDelaySuffix } from "../delay-suffix";

/**
 * The preview-delay pills show their value as the segmented control's second line. The
 * formatter is the single place that turns milliseconds into the localized seconds label.
 */
describe("formatDelaySuffix", () => {
    it("renders the four presets in German", () => {
        expect(formatDelaySuffix(0, "de")).toBe("(0s)");
        expect(formatDelaySuffix(500, "de")).toBe("(0,5s)");
        expect(formatDelaySuffix(1000, "de")).toBe("(1s)");
        expect(formatDelaySuffix(2000, "de")).toBe("(2s)");
    });

    it("uses the locale decimal separator", () => {
        expect(formatDelaySuffix(500, "en")).toBe("(0.5s)");
        expect(formatDelaySuffix(1500, "en")).toBe("(1.5s)");
    });

    it("keeps 100 ms stepper values exact", () => {
        expect(formatDelaySuffix(100, "de")).toBe("(0,1s)");
        expect(formatDelaySuffix(1100, "de")).toBe("(1,1s)");
        expect(formatDelaySuffix(9900, "de")).toBe("(9,9s)");
        expect(formatDelaySuffix(10000, "de")).toBe("(10s)");
    });

    it("fails safe to (0s) for non-finite and negative input", () => {
        expect(formatDelaySuffix(Number.NaN, "de")).toBe("(0s)");
        expect(formatDelaySuffix(Number.POSITIVE_INFINITY, "en")).toBe("(0s)");
        expect(formatDelaySuffix(-500, "de")).toBe("(0s)");
    });

    it("never inserts a space before the unit", () => {
        for (const ms of [0, 500, 1000, 1500, 2000]) {
            expect(formatDelaySuffix(ms, "de")).not.toMatch(/\d\s+s/);
            expect(formatDelaySuffix(ms, "en")).not.toMatch(/\d\s+s/);
        }
    });
});

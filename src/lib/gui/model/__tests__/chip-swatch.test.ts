import { describe, expect, it } from "vitest";
import { ACTIVE_CHIP_PRESETS, INACTIVE_CHIP_PRESETS } from "../../../core/features/chip-colors";
import { buildChipSwatch } from "../chip-swatch";

describe("chip swatch resolver", () => {
    it("renders the default mode as stripes", () => {
        expect(buildChipSwatch("default", "active", "#ff0033")).toEqual({ kind: "striped" });
    });

    it("uses the active preset map for active fields", () => {
        expect(buildChipSwatch("red", "active", "")).toEqual({ kind: "solid", color: ACTIVE_CHIP_PRESETS.red });
    });

    it("uses the inactive preset map for inactive fields", () => {
        expect(buildChipSwatch("blue", "inactive", "")).toEqual({
            kind: "solid",
            color: INACTIVE_CHIP_PRESETS.blue,
        });
        expect(buildChipSwatch("red", "inactive", "")).toEqual({
            kind: "solid",
            color: INACTIVE_CHIP_PRESETS.red,
        });
    });

    it("shows a valid custom hex live", () => {
        expect(buildChipSwatch("custom", "active", " #ff0033 ")).toEqual({
            kind: "custom",
            color: "#ff0033",
        });
        expect(buildChipSwatch("custom", "inactive", "#03f")).toEqual({ kind: "custom", color: "#03f" });
    });

    it("falls back to black for empty or invalid custom hex", () => {
        expect(buildChipSwatch("custom", "active", "")).toEqual({ kind: "custom", color: "#000000" });
        expect(buildChipSwatch("custom", "inactive", "nope")).toEqual({
            kind: "custom",
            color: "#000000",
        });
    });

    it("returns undefined for unknown modes", () => {
        expect(buildChipSwatch("chartreuse", "active", "")).toBeUndefined();
    });
});

import { describe, expect, it } from "vitest";
import { chipRevealTarget, type ChipRect } from "../chip-reveal";

const track: ChipRect = { left: 100, right: 500 };

describe("chipRevealTarget", () => {
    it("returns null when the chip is fully inside the padded viewport", () => {
        expect(chipRevealTarget(track, { left: 120, right: 180 }, 0)).toBeNull();
    });

    it("returns null exactly on the padded edges (strict comparison)", () => {
        expect(chipRevealTarget(track, { left: 108, right: 300 }, 0)).toBeNull();
        expect(chipRevealTarget(track, { left: 200, right: 492 }, 0)).toBeNull();
    });

    it("reveals a chip that crosses the left padded edge", () => {
        expect(chipRevealTarget(track, { left: 90, right: 150 }, 50)).toBe(32);
    });

    it("reveals a chip that crosses the right padded edge", () => {
        expect(chipRevealTarget(track, { left: 480, right: 540 }, 50)).toBe(98);
    });

    it("keeps the 8 px padding when the chip is wider than the viewport", () => {
        expect(chipRevealTarget(track, { left: 0, right: 600 }, 0)).toBe(-108);
    });
});

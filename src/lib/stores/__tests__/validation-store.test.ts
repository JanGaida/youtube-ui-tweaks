// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import type { Settings } from "../../core/settings";

/**
 * Validation store — aggregates feature validators into a reactive path→error map.
 *
 * `validateSettings` is mocked: the registry's own aggregation is covered in
 * registry.test.ts; here we pin the store's map semantics.
 */

const mocks = vi.hoisted(() => ({
    validateSettings: vi.fn(),
}));

vi.mock("../../core/registry", () => ({ validateSettings: mocks.validateSettings }));
vi.mock("../../core/log", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../core/log")>();
    return {
        ...actual,
        default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
});

import { validation } from "../validation.svelte";

const settings = {} as Settings;

beforeEach(() => {
    mocks.validateSettings.mockReset();
    mocks.validateSettings.mockReturnValue([]);
});

describe("ValidationStore", () => {
    it("clears the map when validation passes", () => {
        validation.revalidate(settings);
        expect(validation.errors).toEqual({});
        expect(validation.isValid("styling.titleSize")).toBe(true);
        expect(validation.getError("styling.titleSize")).toBeUndefined();
    });

    it("keys errors by settings path and exposes them", () => {
        mocks.validateSettings.mockReturnValue([{ path: "feedChips.activeColorHex", message: "bad hex" }]);
        validation.revalidate(settings);

        expect(validation.getError("feedChips.activeColorHex")).toEqual({
            path: "feedChips.activeColorHex",
            message: "bad hex",
        });
        expect(validation.isValid("feedChips.activeColorHex")).toBe(false);
        expect(validation.isValid("feedChips.activeColor")).toBe(true);
    });

    it("keeps the last error when a path repeats", () => {
        mocks.validateSettings.mockReturnValue([
            { path: "a.b", message: "first" },
            { path: "a.b", message: "second" },
        ]);
        validation.revalidate(settings);
        expect(validation.getError("a.b")?.message).toBe("second");
    });

    it("replaces the previous state on revalidation", () => {
        mocks.validateSettings.mockReturnValueOnce([{ path: "a.b", message: "bad" }]);
        validation.revalidate(settings);
        expect(validation.isValid("a.b")).toBe(false);

        mocks.validateSettings.mockReturnValueOnce([]);
        validation.revalidate(settings);
        expect(validation.errors).toEqual({});
        expect(validation.isValid("a.b")).toBe(true);
    });

    it("passes the settings object through to the validator", () => {
        const input = { marker: true } as unknown as Settings;
        validation.revalidate(input);
        expect(mocks.validateSettings).toHaveBeenCalledWith(input);
    });
});

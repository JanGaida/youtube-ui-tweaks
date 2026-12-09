import { describe, it, expect, beforeEach, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";

/**
 * System layers — re-applies the kill-switch and anonymize layers from a whole settings tree.
 *
 * Both dependencies own their DOM side effects (covered in their own suites); this pins the
 * wiring: every `system.*` layer is applied from the same settings object.
 */

const mocks = vi.hoisted(() => ({
    applyToggleState: vi.fn(),
    applyAnonymize: vi.fn(),
}));

vi.mock("../system-toggle", () => ({ applyToggleState: mocks.applyToggleState }));
vi.mock("../anonymize", () => ({ applyAnonymize: mocks.applyAnonymize }));

import { applySystemLayers } from "../system-layers";

beforeEach(() => {
    mocks.applyToggleState.mockClear();
    mocks.applyAnonymize.mockClear();
});

describe("applySystemLayers", () => {
    it("applies the kill-switch and anonymize flags from the settings tree", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.system.tweaksEnabled = false;
        settings.system.anonymize = true;

        applySystemLayers(settings);

        expect(mocks.applyToggleState).toHaveBeenCalledWith(false);
        expect(mocks.applyAnonymize).toHaveBeenCalledWith(true);
    });

    it("re-applies the enabled state on a fresh tree", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.system.tweaksEnabled = true;
        settings.system.anonymize = false;

        applySystemLayers(settings);

        expect(mocks.applyToggleState).toHaveBeenCalledWith(true);
        expect(mocks.applyAnonymize).toHaveBeenCalledWith(false);
    });
});

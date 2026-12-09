import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, migrateLegacySettings } from "../settings";

/**
 * Tests for the preview-delay migration (design-contracts.md):
 *
 * Legacy pair `{ enabled, delayMs }` → five-state `preset` (+ `customMs`). The old flat enum
 * can only map its three preset values; every other number keeps its exact delay as `custom`.
 * Pure-logic (node env) — GM_getValue is mocked for the loadSettings cases.
 */

function mockGmGetValue(saved: unknown): void {
    vi.stubGlobal("GM_getValue", (_key: string, _default: string) => JSON.stringify(saved));
}

function unmockGm(): void {
    vi.unstubAllGlobals();
}

/** Runs the migration on a single previewDelay slice and returns it. */
function migrate(previewDelay: Record<string, unknown>): { applied: string[]; pd: Record<string, unknown> } {
    const saved: Record<string, unknown> = { previewDelay };
    const applied = migrateLegacySettings(saved);
    return { applied, pd: saved.previewDelay as Record<string, unknown> };
}

describe("previewDelay enabled/delayMs → preset migration", () => {
    it("maps a disabled feature to off", () => {
        const { applied, pd } = migrate({ enabled: false, delayMs: 1250 });
        expect(pd).toEqual({ preset: "off" });
        expect(applied).toContain("previewDelay enabled/delayMs→preset");
    });

    it("maps delayMs 0 to off", () => {
        const { pd } = migrate({ enabled: true, delayMs: 0 });
        expect(pd.preset).toBe("off");
    });

    it("maps the concrete preset values", () => {
        expect(migrate({ enabled: true, delayMs: 500 }).pd.preset).toBe("short");
        expect(migrate({ enabled: true, delayMs: 1000 }).pd.preset).toBe("normal");
        expect(migrate({ enabled: true, delayMs: 2000 }).pd.preset).toBe("long");
    });

    it("keeps non-preset values as custom (legacy default 1250 included)", () => {
        const legacyDefault = migrate({ enabled: true, delayMs: 1250 });
        expect(legacyDefault.pd).toEqual({ preset: "custom", customMs: 1250 });
        expect(legacyDefault.applied).toContain("previewDelay enabled/delayMs→preset+custom");

        expect(migrate({ enabled: true, delayMs: 750 }).pd).toEqual({ preset: "custom", customMs: 750 });
        expect(migrate({ enabled: true, delayMs: 1234 }).pd).toEqual({ preset: "custom", customMs: 1234 });
    });

    it("clamps legacy delays into the custom range", () => {
        expect(migrate({ enabled: true, delayMs: 10 }).pd).toEqual({ preset: "custom", customMs: 100 });
        expect(migrate({ enabled: true, delayMs: 20000 }).pd).toEqual({ preset: "custom", customMs: 10000 });
    });

    it("maps enabled:true without a numeric delay to the normal preset", () => {
        expect(migrate({ enabled: true }).pd.preset).toBe("normal");
        expect(migrate({ enabled: true, delayMs: "1250" }).pd.preset).toBe("normal");
    });

    it("always removes the legacy keys", () => {
        expect(migrate({ enabled: true, delayMs: 1000 }).pd).toEqual({ preset: "normal" });
        expect(migrate({ preset: "short", customMs: 1500, enabled: true, delayMs: 1250 }).pd).toEqual({
            preset: "short",
            customMs: 1500,
        });
    });

    it("leaves a current payload untouched", () => {
        const { applied, pd } = migrate({ preset: "normal", customMs: 2000 });
        expect(applied).toEqual([]);
        expect(pd).toEqual({ preset: "normal", customMs: 2000 });
    });

    it("deletes an unknown preset so the shipped default applies", () => {
        const { applied, pd } = migrate({ preset: "gigantic", customMs: 1500 });
        expect(pd).toEqual({ customMs: 1500 });
        expect(applied).toContain("previewDelay.preset unknown→default");
    });

    it("deletes a non-finite customMs and clamps a finite one", () => {
        expect(migrate({ preset: "custom" }).pd).toEqual({ preset: "custom" });
        expect(migrate({ preset: "custom", customMs: Number.NaN }).pd).toEqual({ preset: "custom" });
        expect(migrate({ preset: "normal", customMs: -5 }).pd.customMs).toBe(100);
        expect(migrate({ preset: "normal", customMs: 99999 }).pd.customMs).toBe(10000);
    });

    it("is idempotent for a migrated payload", () => {
        expect(migrate({ preset: "custom", customMs: 1250 }).applied).toEqual([]);
        expect(migrate({ preset: "off", customMs: 2000 }).applied).toEqual([]);
    });
});

describe("previewDelay migration through loadSettings", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("preserves an existing user's effective delay (1250 → custom 1250)", () => {
        mockGmGetValue({ previewDelay: { enabled: true, delayMs: 1250 } });
        const result = loadSettings();
        expect(result.previewDelay).toEqual({ preset: "custom", customMs: 1250 });
    });

    it("maps a disabled legacy config to off and fills the other defaults", () => {
        mockGmGetValue({ previewDelay: { enabled: false, delayMs: 2000 } });
        const result = loadSettings();
        expect(result.previewDelay.preset).toBe("off");
        expect(result.previewDelay.customMs).toBe(DEFAULT_SETTINGS.previewDelay.customMs);
    });
});

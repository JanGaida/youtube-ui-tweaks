import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type GuideSettings } from "../settings";
import { resolveGuide } from "../guide/resolve";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide resolve — surface/presentation/launcher matrix
// ─────────────────────────────────────────────────────────────────────────────

function guide(overrides: Partial<GuideSettings> = {}): GuideSettings {
    return { ...structuredClone(DEFAULT_SETTINGS.guide), ...overrides };
}

describe("resolveGuide", () => {
    it("standard keeps YT in charge and ignores the presentation axis", () => {
        const plan = resolveGuide(guide({ surface: "standard", presentation: "float", launcher: "native" }));
        expect(plan.standard).toBe(true);
        expect(plan.drawerSurface).toBe(false);
        expect(plan.overlay).toBe(false);
        expect(plan.docked).toBe(false);
        expect(plan.presentation).toBe("docked");
        expect(plan.launcher).toBe("native");
    });

    it("hidden forces the launcher off and presents no surface", () => {
        const plan = resolveGuide(guide({ surface: "hidden", launcher: "native" }));
        expect(plan.hidden).toBe(true);
        expect(plan.launcher).toBe("hidden");
        expect(plan.clamped).toBe(true);
    });

    it("drawer-only maps docked/float without clamping", () => {
        for (const presentation of ["docked", "float"] as const) {
            const plan = resolveGuide(guide({ surface: "drawer-only", presentation, launcher: "native" }));
            expect(plan.drawerSurface).toBe(true);
            expect(plan.clamped).toBe(false);
            expect(plan.overlay).toBe(presentation === "float");
            expect(plan.docked).toBe(presentation === "docked");
        }
    });

    it("pinned with a native launcher is clamped to launcher=hidden", () => {
        const plan = resolveGuide(guide({ surface: "drawer-only", presentation: "pinned", launcher: "native" }));
        expect(plan.pinned).toBe(true);
        expect(plan.launcher).toBe("hidden");
        expect(plan.clamped).toBe(true);
    });

    it("launcher=hidden + float is clamped to pinned", () => {
        const plan = resolveGuide(guide({ surface: "drawer-only", presentation: "float", launcher: "hidden" }));
        expect(plan.presentation).toBe("pinned");
        expect(plan.pinned).toBe(true);
        expect(plan.clamped).toBe(true);
    });

    it("maps width presets to pixels", () => {
        expect(resolveGuide(guide({ width: "default" })).widthPx).toBeNull();
        expect(resolveGuide(guide({ width: "compact" })).widthPx).toBe(200);
        expect(resolveGuide(guide({ width: "large" })).widthPx).toBe(280);
    });

    it("falls back to the native surface for unknown stored values", () => {
        const plan = resolveGuide(
            guide({
                surface: "hide-override" as never,
                presentation: "pop-in" as never,
                launcher: "off" as never,
            }),
        );
        expect(plan.surface).toBe("standard");
        expect(plan.presentation).toBe("docked");
        expect(plan.launcher).toBe("native");
        expect(plan.clamped).toBe(true);
    });
});

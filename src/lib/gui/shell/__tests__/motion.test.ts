// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { motionBehavior } from "../motion";

/**
 * Programmatic scroll behavior — smooth unless the user asked for reduced motion.
 */

function stubMatchMedia(matches: boolean): void {
    vi.stubGlobal("matchMedia", (query: string) => ({
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
    }));
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("motionBehavior", () => {
    it("scrolls smoothly by default", () => {
        stubMatchMedia(false);
        expect(motionBehavior()).toBe("smooth");
    });

    it("scrolls instantly when reduced motion is requested", () => {
        stubMatchMedia(true);
        expect(motionBehavior()).toBe("auto");
    });
});

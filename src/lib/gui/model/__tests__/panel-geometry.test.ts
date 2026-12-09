import { describe, expect, it } from "vitest";
import {
    PANEL_DEFAULT_HEIGHT,
    PANEL_DEFAULT_WIDTH,
    PANEL_MIN_HEIGHT,
    PANEL_MIN_WIDTH,
    PANEL_VIEWPORT_MARGIN,
    PANEL_WIDTH_PRESETS,
    centerPanelBounds,
    clampPanelBounds,
    clampPanelPosition,
    clampPanelSize,
    cyclePanelWidth,
    normalizePanelBounds,
    resizeCursor,
    resizePanelBounds,
    type PanelBounds,
    type ViewportSize,
} from "../panel-geometry";

const VP: ViewportSize = { width: 1600, height: 1200 };
const CENTERED: PanelBounds = { left: 240, top: 220, width: 1120, height: 760 };

describe("panel geometry", () => {
    it("centers the defaults", () => {
        expect(normalizePanelBounds(null, VP)).toEqual(CENTERED);
        expect(centerPanelBounds(PANEL_DEFAULT_WIDTH, PANEL_DEFAULT_HEIGHT, VP)).toEqual(CENTERED);
    });

    it("restores a saved geometry that fits", () => {
        expect(normalizePanelBounds({ left: 100, top: 80, width: 900, height: 600 }, VP)).toEqual({
            left: 100,
            top: 80,
            width: 900,
            height: 600,
        });
    });

    it("clamps an oversized saved geometry into the viewport frame", () => {
        expect(normalizePanelBounds({ left: 0, top: 0, width: 2000, height: 2000 }, VP)).toEqual({
            left: PANEL_VIEWPORT_MARGIN,
            top: PANEL_VIEWPORT_MARGIN,
            width: VP.width - 2 * PANEL_VIEWPORT_MARGIN,
            height: VP.height - 2 * PANEL_VIEWPORT_MARGIN,
        });
    });

    it("clamps a saved position into the viewport frame", () => {
        expect(normalizePanelBounds({ left: 5000, top: -100, width: 800, height: 600 }, VP)).toEqual({
            left: 784,
            top: PANEL_VIEWPORT_MARGIN,
            width: 800,
            height: 600,
        });
    });

    it("collapses the minimum size on tiny viewports", () => {
        const tiny: ViewportSize = { width: 300, height: 300 };
        expect(normalizePanelBounds(null, tiny)).toEqual({
            left: PANEL_VIEWPORT_MARGIN,
            top: PANEL_VIEWPORT_MARGIN,
            width: 268,
            height: 268,
        });
    });

    it("enforces the configured minimum size", () => {
        expect(clampPanelSize(100, 100, VP)).toEqual({
            width: PANEL_MIN_WIDTH,
            height: PANEL_MIN_HEIGHT,
        });
    });

    it("clamps a position independently", () => {
        expect(clampPanelPosition(-50, 2000, 800, 600, VP)).toEqual({ left: 16, top: 584 });
    });

    it("grows from the east edge and stops at the viewport frame", () => {
        expect(resizePanelBounds(CENTERED, { e: true }, 100, 0, VP)).toEqual({
            ...CENTERED,
            width: 1220,
        });
        expect(resizePanelBounds(CENTERED, { e: true }, 5000, 0, VP)).toEqual({
            ...CENTERED,
            width: 1344,
        });
    });

    it("keeps the opposite edge fixed when resizing from the west", () => {
        expect(resizePanelBounds(CENTERED, { w: true }, -100, 0, VP)).toEqual({
            left: 140,
            top: 220,
            width: 1220,
            height: 760,
        });
        expect(resizePanelBounds(CENTERED, { w: true }, 5000, 0, VP)).toEqual({
            left: 1040,
            top: 220,
            width: 320,
            height: 760,
        });
    });

    it("keeps the opposite edge fixed when resizing from the north", () => {
        expect(resizePanelBounds(CENTERED, { n: true }, 0, -100, VP)).toEqual({
            left: 240,
            top: 120,
            width: 1120,
            height: 860,
        });
    });

    it("caps the south edge at the viewport frame", () => {
        expect(resizePanelBounds(CENTERED, { s: true }, 0, 5000, VP)).toEqual({
            left: 240,
            top: 220,
            width: 1120,
            height: 964,
        });
    });

    it("caps both axes from a corner", () => {
        expect(resizePanelBounds(CENTERED, { s: true, e: true }, 5000, 5000, VP)).toEqual({
            left: 240,
            top: 220,
            width: 1344,
            height: 964,
        });
    });

    it("is idempotent at the max and min caps", () => {
        const maxed = resizePanelBounds(CENTERED, { s: true, e: true }, 5000, 5000, VP);
        expect(resizePanelBounds(maxed, { s: true, e: true }, 1000, 1000, VP)).toEqual(maxed);

        const mined = resizePanelBounds(CENTERED, { w: true }, 5000, 0, VP);
        expect(resizePanelBounds(mined, { w: true }, 1000, 0, VP)).toEqual(mined);
    });

    it("re-clamps bounds after a viewport shrink", () => {
        const shrunk: ViewportSize = { width: 1280, height: 720 };
        const clamped = clampPanelBounds(maxed(), shrunk);
        expect(clamped.left).toBe(16);
        expect(clamped.top).toBe(16);
        expect(clamped.width).toBe(1280 - 2 * PANEL_VIEWPORT_MARGIN);
        expect(clamped.height).toBe(720 - 2 * PANEL_VIEWPORT_MARGIN);
    });

    it("maps directions to CSS cursors", () => {
        expect(resizeCursor({ n: true })).toBe("ns-resize");
        expect(resizeCursor({ e: true })).toBe("ew-resize");
        expect(resizeCursor({ n: true, e: true })).toBe("nesw-resize");
        expect(resizeCursor({ s: true, w: true })).toBe("nesw-resize");
        expect(resizeCursor({ s: true, e: true })).toBe("nwse-resize");
        expect(resizeCursor({ n: true, w: true })).toBe("nwse-resize");
        expect(resizeCursor({})).toBe("default");
        expect(resizeCursor(undefined)).toBe("default");
    });
});

describe("panel width cycle", () => {
    it("keeps the default width in the preset list", () => {
        expect(PANEL_WIDTH_PRESETS).toContain(PANEL_DEFAULT_WIDTH);
    });

    it("walks the presets and wraps from the default back to the narrowest step", () => {
        const atDefault = cyclePanelWidth(CENTERED, VP);
        expect(atDefault).toEqual({ ...CENTERED, width: 360 });

        const at360 = cyclePanelWidth({ ...CENTERED, width: 360 }, VP);
        expect(at360).toEqual({ ...CENTERED, width: 420 });

        const at420 = cyclePanelWidth({ ...CENTERED, width: 420 }, VP);
        expect(at420).toEqual({ ...CENTERED, width: 600 });

        const at600 = cyclePanelWidth({ ...CENTERED, width: 600 }, VP);
        expect(at600).toEqual({ ...CENTERED, width: PANEL_DEFAULT_WIDTH });
    });

    it("starts at the next preset above a custom width", () => {
        const custom: PanelBounds = { left: 100, top: 100, width: 700, height: 700 };
        expect(cyclePanelWidth(custom, VP)).toEqual({ ...custom, width: PANEL_DEFAULT_WIDTH });
    });

    it("keeps left/top and clamps the position while growing", () => {
        const right: PanelBounds = { left: 1224, top: 100, width: 360, height: 700 };
        expect(cyclePanelWidth(right, VP)).toEqual({ left: 1164, top: 100, width: 420, height: 700 });
    });

    it("skips presets that the viewport clamps to the current width", () => {
        const narrow: ViewportSize = { width: 1000, height: 900 };
        const capped: PanelBounds = { left: 16, top: 16, width: 968, height: 760 };
        expect(cyclePanelWidth(capped, narrow)).toEqual({ ...capped, width: 360 });
    });

    it("returns null when every preset clamps to the same width", () => {
        const tiny: ViewportSize = { width: 380, height: 800 };
        const capped: PanelBounds = { left: 16, top: 16, width: 348, height: 760 };
        expect(cyclePanelWidth(capped, tiny)).toBeNull();
    });
});

/** Bounds at the viewport maximum, used by the viewport-shrink test. */
function maxed(): PanelBounds {
    return {
        left: PANEL_VIEWPORT_MARGIN,
        top: PANEL_VIEWPORT_MARGIN,
        width: 1600 - 2 * PANEL_VIEWPORT_MARGIN,
        height: 1200 - 2 * PANEL_VIEWPORT_MARGIN,
    };
}

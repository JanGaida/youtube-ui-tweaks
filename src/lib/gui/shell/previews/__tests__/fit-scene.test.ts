import { describe, expect, it } from "vitest";
import { fitViewBox, SCENE_TARGET_COVERAGE, SCENE_VIEW_HEIGHT, SCENE_VIEW_WIDTH, type SceneBox } from "../fit-scene";

/** The 2 % inset on both sides leaves 96 % of the media for the scene wrapper. */
const SVG_TO_MEDIA = 0.96;
const SVG_COVERAGE = SCENE_TARGET_COVERAGE / SVG_TO_MEDIA;
const EPSILON = 1e-9;

function expectAspect(view: SceneBox): void {
    expect(view.width / view.height).toBeCloseTo(SCENE_VIEW_WIDTH / SCENE_VIEW_HEIGHT, 6);
}

function expectCentered(box: SceneBox, view: SceneBox): void {
    expect(view.x + view.width / 2).toBeCloseTo(box.x + box.width / 2, 6);
    expect(view.y + view.height / 2).toBeCloseTo(box.y + box.height / 2, 6);
}

function expectContained(box: SceneBox, view: SceneBox): void {
    expect(view.x).toBeLessThanOrEqual(box.x + EPSILON);
    expect(view.y).toBeLessThanOrEqual(box.y + EPSILON);
    expect(view.x + view.width).toBeGreaterThanOrEqual(box.x + box.width - EPSILON);
    expect(view.y + view.height).toBeGreaterThanOrEqual(box.y + box.height - EPSILON);
}

describe("fitViewBox", () => {
    it("centers a wide video-item box and caps the media coverage at 96 %", () => {
        const box: SceneBox = { x: 10, y: 31, width: 300, height: 124.39 };
        const view = fitViewBox(box, SVG_COVERAGE);
        expect(view).not.toBeNull();
        if (!view) return;

        expectAspect(view);
        expectCentered(box, view);
        expectContained(box, view);
        expect(box.width / view.width).toBeCloseTo(SVG_COVERAGE, 6);
        expect((box.width / view.width) * SVG_TO_MEDIA).toBeCloseTo(SCENE_TARGET_COVERAGE, 6);
    });

    it("height-limits a portrait-ish symbolic box but still caps the media coverage", () => {
        const box: SceneBox = { x: 66, y: 24, width: 186, height: 132 };
        const view = fitViewBox(box, SVG_COVERAGE);
        expect(view).not.toBeNull();
        if (!view) return;

        expectAspect(view);
        expectCentered(box, view);
        expectContained(box, view);
        expect(box.height / view.height).toBeCloseTo(SVG_COVERAGE, 6);
        expect((box.height / view.height) * SVG_TO_MEDIA).toBeCloseTo(SCENE_TARGET_COVERAGE, 6);
    });

    it("never crops a full-canvas scene", () => {
        const box: SceneBox = { x: 0, y: 0, width: 314, height: 180 };
        const view = fitViewBox(box, SVG_COVERAGE);
        expect(view).not.toBeNull();
        if (!view) return;

        expectAspect(view);
        expectCentered(box, view);
        expectContained(box, view);
        expect(view.height).toBeCloseTo(SCENE_VIEW_HEIGHT, 6);
        expect(box.height / view.height).toBeCloseTo(SVG_COVERAGE, 6);
    });

    it("returns null for an empty box", () => {
        expect(fitViewBox({ x: 10, y: 10, width: 0, height: 20 }, 1)).toBeNull();
        expect(fitViewBox({ x: 10, y: 10, width: 20, height: 0 }, 1)).toBeNull();
    });

    it("returns null for non-positive or non-finite coverage", () => {
        const box: SceneBox = { x: 0, y: 0, width: 100, height: 100 };
        expect(fitViewBox(box, 0)).toBeNull();
        expect(fitViewBox(box, -0.5)).toBeNull();
        expect(fitViewBox(box, Number.NaN)).toBeNull();
    });

    it("clamps coverage above 1 so the content is not cropped", () => {
        const box: SceneBox = { x: 10, y: 20, width: 200, height: 100 };
        const view = fitViewBox(box, 2);
        expect(view).not.toBeNull();
        if (!view) return;

        expectAspect(view);
        expectCentered(box, view);
        expectContained(box, view);
        expect(box.width / view.width).toBeCloseTo(1, 6);
    });
});

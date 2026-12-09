import { describe, expect, it } from "vitest";
import {
    VIDEO_ITEM_BASE_WIDTH,
    VIDEO_ITEM_VARIANT_COUNT,
    videoItemGeometry,
    type VideoItemGeometry,
} from "../video-item-geometry";

/** Numeric metrics that must scale with the item width. */
const SCALED_METRICS: (keyof VideoItemGeometry)[] = [
    "width",
    "height",
    "markPadBottom",
    "markHeight",
    "thumbH",
    "thumbR",
    "avatarCx",
    "avatarCy",
    "avatarR",
    "textX",
    "title1Y",
    "title2Y",
    "title1W",
    "title2W",
    "titleH",
    "titleR",
    "metaY",
    "metaW",
    "metaH",
    "metaR",
];

describe("video-item geometry", () => {
    it("keeps the canonical 16:9 thumbnail", () => {
        const geometry = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        expect(geometry.thumbH / geometry.width).toBeCloseTo(9 / 16, 6);
    });

    it("reserves the native lockup height: two title lines + one metadata row", () => {
        const geometry = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        expect(geometry.height).toBeCloseTo(geometry.metaY + geometry.metaH, 6);
        expect(geometry.height).toBeCloseTo(0.809 * geometry.width, 6);
        expect(geometry.height).toBeGreaterThanOrEqual(geometry.avatarCy + geometry.avatarR);
        expect(geometry.height).toBeGreaterThanOrEqual(geometry.title2Y + geometry.titleH);
    });

    it("pads the marked field with the native bottom margin", () => {
        const geometry = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        expect(geometry.markPadBottom).toBeCloseTo(0.043 * geometry.width, 6);
        expect(geometry.markHeight).toBeCloseTo(geometry.height + geometry.markPadBottom, 6);
        expect(geometry.markHeight).toBeGreaterThan(geometry.height);
    });

    it("places the avatar left of the text column, clear of the thumbnail and metadata", () => {
        const geometry = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        expect(geometry.avatarCx + geometry.avatarR).toBeLessThan(geometry.textX);
        expect(geometry.avatarCy - geometry.avatarR).toBeGreaterThanOrEqual(geometry.thumbH);
        expect(geometry.avatarCy + geometry.avatarR).toBeLessThan(geometry.metaY);
    });

    it("stacks two title lines above the metadata row in the text column", () => {
        const geometry = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        expect(geometry.title1Y).toBeGreaterThan(geometry.thumbH);
        expect(geometry.title2Y).toBeGreaterThan(geometry.title1Y);
        expect(geometry.metaY).toBeGreaterThan(geometry.title2Y + geometry.titleH);
        expect(geometry.title1Y).toBeCloseTo(geometry.title2Y - 0.071 * geometry.width, 6);
    });

    it("scales every metric linearly with the item width", () => {
        const base = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH);
        const doubled = videoItemGeometry(VIDEO_ITEM_BASE_WIDTH * 2);

        for (const key of SCALED_METRICS) {
            expect(doubled[key]).toBeCloseTo(base[key] * 2, 6);
        }
    });

    it("keeps every variant inside the item and varies only the bar lengths", () => {
        const width = 100;
        const variants = Array.from({ length: VIDEO_ITEM_VARIANT_COUNT }, (_, index) =>
            videoItemGeometry(width, index),
        );

        for (const geometry of variants) {
            expect(geometry.textX + geometry.title1W).toBeLessThanOrEqual(geometry.width);
            expect(geometry.textX + geometry.title2W).toBeLessThanOrEqual(geometry.width);
            expect(geometry.textX + geometry.metaW).toBeLessThanOrEqual(geometry.width);
            expect(geometry.title1W).toBeGreaterThan(geometry.title2W);
            expect(geometry.metaW).toBeGreaterThan(0);
        }

        // * Same skeleton, different content lengths: the title width set is distinct.
        expect(new Set(variants.map((geometry) => geometry.title1W)).size).toBe(VIDEO_ITEM_VARIANT_COUNT);
        // * Thickness and avatar never vary between variants.
        expect(new Set(variants.map((geometry) => geometry.titleH)).size).toBe(1);
        expect(new Set(variants.map((geometry) => geometry.avatarR)).size).toBe(1);
    });

    it("clamps out-of-range variants to the available profiles", () => {
        const width = VIDEO_ITEM_BASE_WIDTH;
        expect(videoItemGeometry(width, -1)).toEqual(videoItemGeometry(width, 0));
        expect(videoItemGeometry(width, VIDEO_ITEM_VARIANT_COUNT + 3)).toEqual(
            videoItemGeometry(width, VIDEO_ITEM_VARIANT_COUNT - 1),
        );
        expect(videoItemGeometry(width, Number.NaN)).toEqual(videoItemGeometry(width, 0));
    });

    it("stays finite at zero width", () => {
        const geometry = videoItemGeometry(0);
        for (const key of SCALED_METRICS) {
            expect(Number.isFinite(geometry[key])).toBe(true);
        }
        expect(geometry.height).toBe(0);
        expect(geometry.markHeight).toBe(0);
    });
});

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Live-geometry contract test for the home grid thumbnail box (`home-grid-item` capture).
 *
 * The capture stores layout-relevant COMPUTED values as comment blocks inside
 * `<style id="fixture-computed">`. `stylesOnly` targets are prefixed with their selector
 * (`/* .ytThumbnailViewModelHost *\/`), followed by one `/* <tag> { <prop>: <val> } *\/` line per
 * property — this test parses those numbers and asserts the box ratio directly on LIVE data.
 *
 * ! Contract: the recorded thumbnail box must be 16:9 (within 2 %). The card image renders with
 *   `object-fit: cover` (`ytCoreImageContentModeScaleAspectFill`), so any flatter box is a hard
 *   picture CUT — the bug reported 2026-11-23 ("first row thumbnail cut at the top").
 * ! The fixture is gitignored: absent on a fresh clone/CI → the suite skips. A capture taken
 *   before 2026-11-23 has no `.ytThumbnailViewModelHost` block and no `aspect-ratio` property;
 *   the tests skip until the fixture is recaptured (`npm run fixtures:capture`).
 */

const FIXTURE = "home-grid-item";
const THUMB_SELECTOR = ".ytThumbnailViewModelHost";
/** 16:9 as height / width. */
const ASPECT = 9 / 16;
/** Allowed relative deviation (subpixel rounding + zoom rounding in the captured values). */
const TOLERANCE = 0.02;

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = resolve(__dirname, "..", "__fixtures__", `${FIXTURE}.fixture.html`);

/** One captured computed-style block (`/* <selector> *\/` + per-property comment lines). */
type CapturedBlock = Record<string, string>;

/**
 * Parses the captured computed-style blocks of a selector out of a raw fixture.
 *
 * @param raw - Raw `.fixture.html` content.
 * @param selector - The `stylesOnly` target selector prefix to collect (e.g. `.ytThumbnailViewModelHost`).
 * @returns One property map per captured element (empty when the fixture predates the probe).
 */
function capturedBlocks(raw: string, selector: string): CapturedBlock[] {
    const styleMatch = raw.match(/<style id="fixture-computed"[^>]*>([\s\S]*?)<\/style>/);
    if (!styleMatch) return [];
    const blocks: CapturedBlock[] = [];
    let current: CapturedBlock | null = null;
    for (const line of styleMatch[1].split("\n")) {
        const trimmed = line.trim();
        // * Header lines are `/* <selector> *\/`; property lines carry `{ … }` and must not match.
        const header = trimmed.match(/^\/\* ([^*{}]+?) \*\/$/);
        if (header) {
            // * Accept both the plain selector and a scoped target (`ytd-rich-item-renderer …`).
            current = header[1].trim().endsWith(selector) ? {} : null;
            if (current) blocks.push(current);
            continue;
        }
        if (!current) continue;
        const prop = trimmed.match(/^\/\* \S+ \{ ([a-z-]+): (.+) \} \*\/$/);
        if (prop) current[prop[1]] = prop[2];
    }
    return blocks;
}

/** Parses a captured CSS length (`"513.03px"`) to a number. */
function px(value: string | undefined): number {
    return value ? Number.parseFloat(value) : Number.NaN;
}

/**
 * Border-box height of the thumbnail.
 *
 * ! LIVE FACT (capture 2026-11-23): YouTube does NOT use `aspect-ratio` on
 *   `.ytThumbnailViewModelHost` — the box is `height: 0` plus `padding-top: 56.25%`
 *   (percentage padding resolves against the WIDTH), `overflow: hidden`, and the `<img>`
 *   fills it with `object-fit: cover`. So the visible height lives in `padding-top`.
 */
function boxHeight(block: Record<string, string>): number {
    return px(block.height) + px(block["padding-top"]) + px(block["padding-bottom"]);
}

const RAW = existsSync(FIXTURE_PATH) ? readFileSync(FIXTURE_PATH, "utf-8") : "";
const THUMB_BLOCKS = capturedBlocks(RAW, THUMB_SELECTOR);

describe.skipIf(THUMB_BLOCKS.length === 0)("captured home-grid thumbnail geometry", () => {
    it("capture records the thumbnail chain with the layout properties", () => {
        expect(THUMB_BLOCKS.length).toBeGreaterThan(0);
        for (const block of THUMB_BLOCKS) {
            expect(block.display).toBeDefined();
            expect(block.overflow).toBe("hidden");
            expect(px(block.width)).toBeGreaterThan(0);
            expect(boxHeight(block)).toBeGreaterThan(0);
        }
    });

    it("live thumbnail box keeps the 16:9 border-box ratio (no cover-crop cut)", () => {
        for (const block of THUMB_BLOCKS) {
            const width = px(block.width);
            const ratio = boxHeight(block) / width;
            expect(Math.abs(ratio - ASPECT)).toBeLessThanOrEqual(TOLERANCE);
        }
    });

    it("live thumbnail box derives its height from the percentage padding, not from a height", () => {
        for (const block of THUMB_BLOCKS) {
            // * Height must stay 0: any non-zero height competes with the padding ratio box and
            //   is the only way a rule could crop the `object-fit: cover` image.
            expect(px(block.height)).toBe(0);
            // * `aspect-ratio: auto` — the ratio contract is the padding, not the property.
            expect(block["aspect-ratio"]).toBe("auto");
            expect(px(block["padding-top"]) / px(block.width)).toBeCloseTo(ASPECT, 2);
        }
    });
});

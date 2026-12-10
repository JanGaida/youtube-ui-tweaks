// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";

/**
 * Native-geometry drift guard for the guide drawer (`guide-full` capture).
 *
 * ! What fixtures CAN do: a `stylesOnly` capture records the computed native geometry
 *   (`#guide` top, `#contentContainer` vertical paddings) and proves the live scroll container
 *   is still `#guide-inner-content`. If YouTube changes the reserve/carrier, this fails and
 *   points at the two places that model it (`src/lib/core/guide/css.ts` + the synthetic shell in
 *   `e2e/tests/guide-drawer.spec.ts`).
 * ! What fixtures CANNOT do: measure positions. There is no layout engine in jsdom, so the
 *   actual band/height contract is pinned by `e2e/tests/guide-drawer.spec.ts` (real browser,
 *   both native layouts). This test is the capture-time alarm, not the layout gate.
 * ! Fixtures are gitignored. A guide-full capture from before the stylesOnly roots were added
 *   has no `#contentContainer`/`#guide-inner-content` blocks — the suite skips until
 *   `npm run fixtures:capture` refreshes it.
 */

const DRAWER = "tp-yt-app-drawer#guide";
const CONTAINER = "#contentContainer";

type CapturedBlock = Record<string, string>;

/** The native matrices modeled by the extension (measured 2026-12-10). */
const SUPPORTED = [
    { layout: "wide", top: 56, padTop: 0, padBottom: 120 },
    { layout: "compact", top: -120, padTop: 120, padBottom: 120 },
] as const;

/**
 * Parses the headed computed-style blocks (`/* <selector> *\/` + per-property comment lines)
 * from `<style id="fixture-computed">`. Only `stylesOnly` targets get a selector header.
 *
 * @param raw - Raw `.fixture.html` content.
 * @returns Selector → property map (later roots with the same selector win).
 */
function styledBlocks(raw: string): Map<string, CapturedBlock> {
    const styleMatch = raw.match(/<style id="fixture-computed"[^>]*>([\s\S]*?)<\/style>/);
    const blocks = new Map<string, CapturedBlock>();
    if (!styleMatch) return blocks;
    let current: CapturedBlock | null = null;
    for (const line of styleMatch[1].split("\n")) {
        const trimmed = line.trim();
        // * Header lines are `/* <selector> *\/`; property lines carry `{ … }` and must not match.
        const header = trimmed.match(/^\/\* ([^*{}]+?) \*\/$/);
        if (header) {
            current = {};
            blocks.set(header[1].trim(), current);
            continue;
        }
        if (!current) continue;
        const prop = trimmed.match(/^\/\* \S+ \{ ([a-z-]+): (.+) \} \*\/$/);
        if (prop) current[prop[1]] = prop[2];
    }
    return blocks;
}

/** Parses a captured CSS length (`"120px"`) to a number. */
function px(value: string | undefined): number {
    return value ? Number.parseFloat(value) : Number.NaN;
}

// * `loadFixture` also registers this file as the fixture's test reference (fixtures:check).
const RAW = fixtureExists("guide-full") ? loadFixture("guide-full").raw : "";
const BLOCKS = styledBlocks(RAW);
const DRAWER_BLOCK = BLOCKS.get(DRAWER);
const CONTAINER_BLOCK = BLOCKS.get(CONTAINER);
const INNER_KEY = [...BLOCKS.keys()].find((key) => key.endsWith("#guide-inner-content"));
const INNER_BLOCK = INNER_KEY ? BLOCKS.get(INNER_KEY) : undefined;

describe.skipIf(!DRAWER_BLOCK || !CONTAINER_BLOCK || !INNER_BLOCK)("captured guide native geometry", () => {
    it("native drawer band matches one of the shell-modeled layouts (wide/compact)", () => {
        const top = px(DRAWER_BLOCK?.top);
        const padTop = px(CONTAINER_BLOCK?.["padding-top"]);
        const padBottom = px(CONTAINER_BLOCK?.["padding-bottom"]);
        const match = SUPPORTED.find(
            (layout) =>
                Math.abs(top - layout.top) <= 1 &&
                Math.abs(padTop - layout.padTop) <= 1 &&
                Math.abs(padBottom - layout.padBottom) <= 1,
        );
        expect(
            match,
            `native guide geometry changed: ${DRAWER} top ${top}px, ${CONTAINER} padding ${padTop}/${padBottom}px. ` +
                "Update src/lib/core/guide/css.ts and the wide/compact shell in e2e/tests/guide-drawer.spec.ts.",
        ).toBeDefined();
    });

    it("still records the live inner scroll container", () => {
        expect(INNER_KEY).toContain("#guide-inner-content");
        expect(INNER_BLOCK?.display).toBeDefined();
        expect(px(INNER_BLOCK?.height)).toBeGreaterThan(0);
        // * The live scroller is the node that needs `overscroll-behavior: contain`.
        expect(INNER_BLOCK?.overflow).toMatch(/auto|scroll/);
    });
});
